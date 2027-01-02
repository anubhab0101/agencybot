import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Injectable, OnModuleInit } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service.js';
import { InstagramApiClient } from '../instagram-api.client.js';
import { MediaHandler } from '../media-handler.js';
import { RealtimeGateway } from '../../realtime/realtime.gateway.js';
import { NormalizedMessage } from '../message-normalizer.js';
import { WhatsAppService } from '../../channels/whatsapp.service.js';
import { buildUpiPaymentLink, generateUpiQrBuffer } from '../../../common/utils/upi-payment.js';
import { generateQuotationPdfBuffer } from '../../../common/utils/quotation-pdf.js';
import { SubscriptionStatus } from '../../../common/types';
import { MessageStatus } from '../../../common/types';
import {
  NemotronClient,
  RagEngine,
  buildDynamicSystemPrompt,
  analyzeCustomerChatStyle,
  classifyQueryComplexity,
  ALL_TOOLS,
  ToolExecutor,
  ChatMessage,
} from '@agencybot/ai-engine';

export interface InboundMessageJobData {
  message: NormalizedMessage;
  conversationId: string;
  channelId: string;
  businessId: string;
}

@Processor('messaging-queue')
export class MessageProcessorWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(MessageProcessorWorker.name);
  private readonly nemotron = new NemotronClient();
  private readonly ragEngine = new RagEngine();
  private readonly toolExecutor = new ToolExecutor();

  constructor(
    private readonly prisma: PrismaService,
    private readonly instagramApi: InstagramApiClient,
    private readonly mediaHandler: MediaHandler,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly whatsAppService: WhatsAppService,
  ) {
    super();
  }

  onModuleInit() {
    this.whatsAppService.setDirectMessageHandler((data) =>
      this.processDirect(data),
    );
  }

  /**
   * Direct in-process fallback when BullMQ/Redis is unavailable.
   */
  async processDirect(data: InboundMessageJobData): Promise<any> {
    return this.processInboundData(data, {
      jobId: `direct-${data.message.externalId}`,
      attemptsMade: 0,
      maxAttempts: 1,
    });
  }

  /**
   * Main BullMQ consumer pipeline for inbound customer messages
   */
  async process(job: Job<InboundMessageJobData>): Promise<any> {
    return this.processInboundData(job.data, {
      jobId: String(job.id ?? job.data.message.externalId),
      attemptsMade: job.attemptsMade,
      maxAttempts: job.opts?.attempts || 3,
    });
  }

  private async processInboundData(
    data: InboundMessageJobData,
    jobMeta: { jobId: string; attemptsMade: number; maxAttempts: number },
  ): Promise<any> {
    const { message, conversationId, channelId, businessId } = data;
    this.logger.log(
      `[Worker] Processing message job ${jobMeta.jobId} for conversation ${conversationId} (${message.channelType})`
    );

    // =========================================================================
    // STEP 1: Check business automation toggle and human takeover status
    // =========================================================================
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
        profile: true,
        agentConfig: true,
      },
    });

    if (!business) {
      this.logger.warn(`[Worker] Business ${businessId} not found. Aborting job.`);
      return { skipped: true, reason: 'Business not found' };
    }

    if (!business.active || !business.isActive || !business.automationEnabled) {
      this.logger.log(
        `[Worker] Automation disabled for business "${business.name}" (${business.id}). Skipping AI response.`
      );
      return { skipped: true, reason: 'Automation disabled' };
    }

    const subscription = business.subscriptions[0];
    const periodEnd = subscription?.currentPeriodEnd || subscription?.renewalDate;
    if (
      subscription &&
      (subscription.status === SubscriptionStatus.CANCELLED ||
        subscription.status === SubscriptionStatus.PAST_DUE ||
        subscription.status === 'EXPIRED' ||
        subscription.status === 'PAUSED' ||
        (periodEnd && periodEnd < new Date()))
    ) {
      return { skipped: true, reason: 'Subscription inactive or past due' };
    }

    if (subscription?.maxConversationsPerMonth) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const conversationsThisMonth = await this.prisma.conversation.count({
        where: { businessId, createdAt: { gte: monthStart } },
      });
      if (conversationsThisMonth >= subscription.maxConversationsPerMonth) {
        return { skipped: true, reason: 'Monthly conversation limit reached' };
      }
    }

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { contact: true },
    });

    if (!conversation || conversation.businessId !== businessId || conversation.channelId !== channelId) {
      this.logger.warn(`[Worker] Conversation ${conversationId} does not match the queued tenant/channel.`);
      return { skipped: true, reason: 'Conversation not found' };
    }

    if (conversation.humanTakeover || conversation.status === 'TAKEN_OVER') {
      const convMeta = (conversation.metadata as Record<string, unknown>) || {};
      const takeoverUntilRaw = convMeta.ownerTakeoverUntil;
      const takeoverUntilMs =
        typeof takeoverUntilRaw === 'string' ? Date.parse(takeoverUntilRaw) : NaN;
      const isExpired24h =
        Number.isFinite(takeoverUntilMs) && Date.now() >= takeoverUntilMs;

      if (isExpired24h) {
        this.logger.log(
          `[Worker] 24h owner takeover expired for conversation ${conversationId}; auto-resuming AI replies.`,
        );
        await this.prisma.conversation.update({
          where: { id: conversationId },
          data: {
            humanTakeover: false,
            status: 'OPEN',
            metadata: {
              ...convMeta,
              ownerTakeoverUntil: null,
              handoffReason: null,
              autoResumedAt: new Date().toISOString(),
            } as any,
          },
        });
      } else {
        this.logger.log(
          `[Worker] Conversation ${conversationId} is currently under HUMAN_TAKEOVER. Automated AI reply paused.`,
        );
        return { skipped: true, reason: 'Human takeover active' };
      }
    }

    // Process media and check if deferral message is required (for voice/video/doc)
    const mediaResult = await this.mediaHandler.handleInboundMedia(
      message,
      conversationId
    );

    if (mediaResult.requiresDeferral && mediaResult.deferralMessage) {
      this.logger.log(
        `[Worker] Media type "${message.contentType}" requires deferral. Sending polite holding message.`
      );
      await this.sendOutboundResponse(
        businessId,
        conversationId,
        channelId,
        message,
        mediaResult.deferralMessage
      );
      return { deferred: true };
    }

    const effectiveUserPrompt = mediaResult.processedText.trim();
    if (!effectiveUserPrompt) {
      this.logger.warn('[Worker] Effective user prompt is empty. Skipping AI generation.');
      return { skipped: true, reason: 'Empty user prompt' };
    }

    // =========================================================================
    // STEP 2: Load history, build dynamic prompt, retrieve RAG knowledge
    // =========================================================================
    
    // 2a. Load recent conversation history (last 10 messages)
    const recentMessages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    // Reverse to chronological order
    recentMessages.reverse();

    // 2b. Retrieve verified context via RAG Engine (only call embeddings if vectors exist;
    // otherwise fall back directly to active KnowledgeEntry rows from TiDB).
    let ragResult = {
      chunks: [] as any[],
      formattedContext: '',
      query: effectiveUserPrompt,
      totalFound: 0,
    };
    const embeddedChunkCount = await this.prisma.knowledgeChunk.count({
      where: {
        businessId,
        embedding: { not: null },
        entry: { isActive: true },
      },
    });
    if (embeddedChunkCount > 0) {
      try {
        ragResult = await this.ragEngine.retrieveContext(
          businessId,
          effectiveUserPrompt,
          5,
          this.prisma
        );
        this.logger.log(
          `[Worker] RAG retrieved ${ragResult.chunks.length} knowledge chunks for query.`
        );
      } catch (ragError: any) {
        this.logger.warn(
          `[Worker] RAG retrieval failed for business ${businessId}; falling back to direct KB entries (${ragError?.status ? `HTTP ${ragError.status}` : ragError?.code || ragError?.message}).`
        );
      }
    }

    if (!ragResult.formattedContext) {
      const directContext = await this.loadDirectKnowledgeContext(
        businessId,
        effectiveUserPrompt,
      );
      if (directContext.formattedContext) {
        ragResult = {
          chunks: directContext.chunks,
          formattedContext: directContext.formattedContext,
          query: effectiveUserPrompt,
          totalFound: directContext.chunks.length,
        };
        this.logger.log(
          `[Worker] Loaded ${directContext.chunks.length} active KB entries directly from TiDB for business ${businessId}.`
        );
      }
    }

    // 2c. Build Dynamic Business System Prompt
    const businessSettings = (business.settings as Record<string, any>) || {};
    const profile = business.profile;
    const profileContact = (profile?.contactInfo as Record<string, any>) || {};
    const rawHours = profile?.operatingHours || businessSettings.operatingHours;
    let operatingHours: any = null;
    if (rawHours && typeof rawHours === 'object') {
      const hours = rawHours as Record<string, any>;
      if (Array.isArray(hours.schedule)) {
        operatingHours = hours;
      } else {
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const schedule = dayNames.map((dayName, index) => {
          const value = hours[dayName.toLowerCase()] || hours[dayName] || hours[index];
          if (!value || typeof value !== 'object') return { day: index, isOpen: false, slots: [] };
          const slots = Array.isArray(value.slots)
            ? value.slots
            : value.open && value.close
              ? [{ open: value.open, close: value.close }]
              : [];
          return {
            day: index,
            isOpen: typeof value.isOpen === 'boolean' ? value.isOpen : !value.closed,
            slots,
          };
        });
        operatingHours = { timezone: hours.timezone || business.timezone, schedule };
      }
    }
    const rawPolicies = profile?.policies || businessSettings.policies || [];
    const policies = Array.isArray(rawPolicies)
      ? rawPolicies
      : rawPolicies && typeof rawPolicies === 'object'
        ? Object.entries(rawPolicies).map(([title, content]) => ({ title, content: String(content) }))
        : [];
    const configuredToolNames = Array.isArray(business.agentConfig?.toolsEnabled)
      ? new Set(
          business.agentConfig.toolsEnabled
            .filter((toolName: unknown): toolName is string => typeof toolName === 'string')
            .map((toolName: string) => toolName.trim()),
        )
      : null;
    const toolSettingByName: Record<string, string> = {
      appointment_booking: 'appointmentBooking',
      reschedule_appointment: 'appointmentBooking',
      cancel_appointment: 'appointmentBooking',
      check_availability: 'appointmentBooking',
      order_placement: 'orders',
      product_lookup: 'productLookup',
      price_quote: 'quotes',
      generate_upi_payment: 'quotes',
      lead_capture: 'leadCapture',
    };
    const configuredToolAliases: Record<string, string[]> = {
      appointment_booking: ['appointment_booking', 'book_appointment'],
      reschedule_appointment: ['reschedule_appointment', 'appointment_booking', 'book_appointment'],
      cancel_appointment: ['cancel_appointment', 'appointment_booking', 'book_appointment'],
      check_availability: ['check_availability', 'appointment_booking', 'book_appointment'],
      order_placement: ['order_placement'],
      product_lookup: ['product_lookup'],
      price_quote: ['price_quote', 'get_service_quote'],
      generate_upi_payment: ['generate_upi_payment', 'price_quote', 'get_service_quote'],
      lead_capture: ['lead_capture', 'capture_lead'],
      send_media_asset: ['send_media_asset'],
      human_handoff: ['human_handoff'],
    };
    const mediaCatalog = Array.isArray(businessSettings.mediaCatalog)
      ? businessSettings.mediaCatalog.filter(
          (item: any) => item && typeof item.title === 'string' && typeof item.url === 'string',
        )
      : [];

    // Inspect ONLY the customer's actual typed text (never system image analysis markers).
    const rawCustomerTypedText = (message.text || '').trim();
    const isMediaPlaceholder =
      !rawCustomerTypedText ||
      /^\[(IMAGE|VIDEO|AUDIO|DOCUMENT|TEXT|Customer sent a sticker)\]$/i.test(rawCustomerTypedText);
    const wantsImageByText =
      !isMediaPlaceholder &&
      /\b(image|images|iamge|imge|imgae|img|imgs|photo|photos|phto|pic|pics|picture|sample|design|gallery|tasveer|snap)\b/i.test(rawCustomerTypedText);
    const wantsPdfByText =
      !isMediaPlaceholder &&
      /\b(pdf|pfd|brochure|brocher|broucher|catalog|catalogue|catlog|catlogue|price\s*list|rate\s*list|menu|deck|doc|document)\b/i.test(rawCustomerTypedText);
    const customerExplicitlyAsksForMedia =
      (wantsImageByText || wantsPdfByText) &&
      (message.contentType !== 'IMAGE' || /\b(bhejo|send|share|chahiye|de do|dedo|dikhao)\b/i.test(rawCustomerTypedText));

    // When a customer SENDS a photo without asking for our files, completely disable
    // send_media_asset and omit catalog titles so the AI never hallucinates them back!
    const allowMediaCatalogThisTurn =
      mediaCatalog.length > 0 &&
      message.channelType === 'WHATSAPP' &&
      (message.contentType !== 'IMAGE' || customerExplicitlyAsksForMedia);

    const hasConfiguredUpi = Boolean(
      typeof businessSettings.upiId === 'string' &&
        businessSettings.upiId.trim().includes('@'),
    );

    const enabledTools = business.agentConfig?.enableFunctionCalling === false
      ? []
      : ALL_TOOLS.filter((tool) => {
          const name = tool.function.name;
          if (name === 'human_handoff') return true;
          if (name === 'send_media_asset') return allowMediaCatalogThisTurn;
          if (name === 'generate_upi_payment') return hasConfiguredUpi && message.channelType === 'WHATSAPP';

          const settingsKey = toolSettingByName[name];
          const businessToggle = settingsKey ? businessSettings.tools?.[settingsKey] : undefined;
          if (typeof businessToggle === 'boolean') return businessToggle;

          if (!configuredToolNames) return true;
          return (configuredToolAliases[name] || [name]).some((alias) => configuredToolNames.has(alias));
        });
    const enabledToolNames = new Set(enabledTools.map((tool) => tool.function.name));

    const hasPriorAiReply = recentMessages.some(
      (msg) => msg.senderType === 'BOT' || msg.senderType === 'AI',
    );

    const mediaCatalogInstruction = allowMediaCatalogThisTurn
      ? `\n\nAVAILABLE PDFs & IMAGES (DIRECT SEND — DO NOT ASK PERMISSION, DO NOT WRITE FILE NAMES OR "SENDING..." TEXT):\nWhenever customer asks for a brochure, pdf, catalog, price list, photo, or image, call \`send_media_asset\` directly. Do NOT output catalog titles like "${mediaCatalog[0]?.title || ''}" as text.\n${mediaCatalog
          .map((item: any) => `- "${item.title}" (${String(item.type || 'PDF').toUpperCase()})`)
          .join('\n')}`
      : '';

    // Analyze customer's real texting style from recent inbound messages (zero latency)
    const customerInboundTexts = recentMessages
      .filter(
        (m) =>
          m.senderType === 'CONTACT' ||
          m.senderType === 'CUSTOMER' ||
          m.senderType === 'USER',
      )
      .map((m) => m.content || m.textContent || '');
    if (effectiveUserPrompt) customerInboundTexts.push(effectiveUserPrompt);
    const customerStyle = analyzeCustomerChatStyle(customerInboundTexts);

    const salesMode: 'STANDARD' | 'SALES_CLOSER' =
      String(businessSettings.salesMode || '').toUpperCase() === 'SALES_CLOSER'
        ? 'SALES_CLOSER'
        : 'STANDARD';
    const selectedReferenceChats = this.selectRelevantReferenceChats(
      businessSettings,
      rawCustomerTypedText || effectiveUserPrompt,
    );

    const systemPrompt = buildDynamicSystemPrompt(
      {
        id: business.id,
        name: business.name,
        industry: business.industry,
        description: business.description,
        timezone: business.timezone,
        settings: businessSettings,
        phone: profileContact.phone || businessSettings.phone,
        email: profileContact.email || businessSettings.email,
        website: profile?.website || businessSettings.website,
        operatingHours,
        policies,
      },
      {
        toneOfVoice: businessSettings.toneOfVoice || businessSettings.tone || profile?.tone || 'FRIENDLY',
        defaultLanguage: profile?.defaultLanguage || 'en',
        supportedLanguages: Array.isArray(profile?.supportedLanguages)
          ? profile.supportedLanguages.filter((language: unknown): language is string => typeof language === 'string')
          : undefined,
        fallbackMessage: profile?.fallbackMessage || undefined,
        customInstructions:
          `${businessSettings.customInstructions || profile?.aiInstructions || business.agentConfig?.systemPrompt || ''}${mediaCatalogInstruction}`.trim(),
      },
      enabledTools,
      {
        retrievedContext: ragResult.formattedContext,
        customerName: conversation.contact?.name || message.senderName || 'Valued Customer',
        customerPhone: conversation.contact?.phone || message.senderExternalId,
        channelType: message.channelType,
        currentDateTime: new Date(),
        isFirstReply: !hasPriorAiReply,
        customerStyleInstruction: customerStyle.summaryInstruction,
        salesMode,
        referenceChats: selectedReferenceChats,
      }
    );

    // 2d. Prepare Chat Messages array for Nemotron
    const chatMessages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
    ];

    // Append historical turns
    for (const msg of recentMessages) {
      if (msg.senderType === 'BOT' || msg.senderType === 'AI') {
        chatMessages.push({ role: 'assistant', content: msg.content || msg.textContent || '' });
      } else if (
        msg.senderType === 'USER' ||
        msg.senderType === 'CONTACT' ||
        msg.senderType === 'CUSTOMER' ||
        msg.senderType === 'HUMAN_AGENT'
      ) {
        const rawText = msg.content || msg.textContent || '';
        const normalizedHistoryText =
          rawText === '[IMAGE]'
            ? '(Customer sent a photo — they are sharing an image, NOT asking you to send one)'
            : rawText === '[DOCUMENT]'
              ? '(Customer sent a document — they are sharing a file, NOT asking you to send one)'
              : rawText;
        chatMessages.push({ role: 'user', content: normalizedHistoryText });
      }
    }

    // Ensure current prompt is appended
    const lastMsg = chatMessages[chatMessages.length - 1];
    if (!lastMsg || lastMsg.role !== 'user' || lastMsg.content !== effectiveUserPrompt) {
      chatMessages.push({ role: 'user', content: effectiveUserPrompt });
    }

    // =========================================================================
    // STEP 3: Call Nemotron with tools & handle tool calling loop
    // =========================================================================
    let finalReplyText = '';
    let pendingOwnerHandoffAlert: {
      businessId: string;
      businessName: string;
      savedPhone: string;
      customerName: string;
      customerPhone: string;
      reason: string;
      latestMessage: string;
    } | null = null;
    let pendingOwnerAppointmentAlert: {
      businessId: string;
      businessName: string;
      savedPhone: string;
      timezone: string;
      args: Record<string, any>;
      customerFallbackPhone: string;
      customerFallbackName: string;
      resultData?: unknown;
      cardType?: 'BOOKED' | 'RESCHEDULED' | 'CANCELLED';
    } | null = null;
    let customerAppointmentCardText: string | null = null;
    let pendingUpiQr: {
      upiLink: string;
      amount: number;
      note: string;
      businessName: string;
      upiId: string;
    } | null = null;
    let pendingQuotationPdf: {
      quoteId: string;
      customerName: string;
      customerPhone?: string;
      items: Array<{ description: string; quantity: number; unitPrice: number; total?: number }>;
      notes?: string;
    } | null = null;
    const pendingMediaAssets: Array<{
      type: 'PDF' | 'IMAGE';
      title: string;
      url: string;
      fileName: string;
      mimeType: string;
      caption?: string;
    }> = [];

    // Route query complexity locally (zero latency, zero extra API cost):
    // FAST -> nemotron-3.5-lightning-30b-a3b (greetings, short msgs, direct media requests)
    // SMART -> nemotron-3-ultra-550b-a55b (complex questions, policies, images, bookings, quotes)
    const routeDecision = classifyQueryComplexity(rawCustomerTypedText, {
      hasImage: message.contentType === 'IMAGE',
      historyLength: recentMessages.length,
    });
    const selectedModel =
      routeDecision.tier === 'SMART'
        ? this.nemotron.smartModel
        : this.nemotron.fastModel;
    this.logger.log(
      `[Worker] Model route: ${routeDecision.tier} -> ${selectedModel} (${routeDecision.reason})`,
    );

    try {
      if (message.channelType === 'WHATSAPP') {
        void this.whatsAppService.sendPresence(
          businessId,
          message.senderExternalId,
          'composing',
        );
      }

      const maxReplyTokens =
        customerStyle.length === 'ULTRA_SHORT' && routeDecision.tier === 'FAST'
          ? 220
          : routeDecision.tier === 'SMART'
            ? 700
            : String(
                  businessSettings.toneOfVoice || businessSettings.tone || profile?.tone || '',
                ).toUpperCase() === 'HUMAN'
              ? 650
              : 420;

      let aiResponse;
      try {
        aiResponse = await this.nemotron.generateTextResponse({
          model: selectedModel,
          messages: chatMessages,
          tools: enabledTools,
          temperature: 0.4,
          maxTokens: maxReplyTokens,
        });
      } catch (primaryErr: any) {
        if (selectedModel !== this.nemotron.fastModel) {
          this.logger.warn(
            `[Worker] SMART model (${selectedModel}) failed (${primaryErr?.message}); falling back to FAST model (${this.nemotron.fastModel}).`,
          );
          aiResponse = await this.nemotron.generateTextResponse({
            model: this.nemotron.fastModel,
            messages: chatMessages,
            tools: enabledTools,
            temperature: 0.4,
            maxTokens: maxReplyTokens,
          });
        } else {
          throw primaryErr;
        }
      }

      // Execute function calls returned by Nemotron; custom tool payloads are not supported.
      const functionToolCalls = (aiResponse.toolCalls || []).filter(
        (toolCall): toolCall is Extract<typeof toolCall, { type: 'function' }> => toolCall.type === 'function',
      );
      if (functionToolCalls.length > 0) {
        this.logger.log(
          `[Worker] Nemotron requested ${functionToolCalls.length} tool calls: ${functionToolCalls
            .map((toolCall) => toolCall.function.name)
            .join(', ')}`
        );

        // Append assistant's tool-call message
        chatMessages.push(aiResponse.rawMessage as ChatMessage);

        let handoffTriggered = false;

        for (const toolCall of functionToolCalls) {
          if (!enabledToolNames.has(toolCall.function.name)) {
            chatMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              content: JSON.stringify({
                success: false,
                message: 'This action is disabled in the business configuration. No action was taken.',
              }),
            });
            continue;
          }

          let parsedArgs: Record<string, any>;
          try {
            const parsed = JSON.parse(toolCall.function.arguments);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              throw new Error('Tool arguments must be a JSON object');
            }
            parsedArgs = parsed;
          } catch (parseErr) {
            this.logger.error(
              `Failed to parse arguments for tool ${toolCall.function.name}:`,
              parseErr
            );
            chatMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              content: JSON.stringify({ success: false, message: 'Tool arguments were invalid JSON; no action was taken.' }),
            });
            continue;
          }

          const executionResult = await this.toolExecutor.execute(
            toolCall.function.name,
            parsedArgs,
            {
              businessId,
              conversationId,
              contactId: conversation.contactId,
              db: this.prisma,
              realtimeEmitter: (event, payload) => {
                if (event === 'conversation:handoff') {
                  this.realtimeGateway.emitHumanTakeoverAlert(businessId, payload);
                }
              },
            }
          );

          if (executionResult.handoffTriggered) {
            handoffTriggered = true;
            pendingOwnerHandoffAlert = {
              businessId,
              businessName: business.name,
              savedPhone: String(profileContact.phone || businessSettings.phone || ''),
              customerName: conversation.contact?.name || message.senderName || 'Customer',
              customerPhone: conversation.contact?.phone || message.senderExternalId,
              reason: String(parsedArgs.reason || 'Customer requested human assistance'),
              latestMessage: effectiveUserPrompt,
            };
          }

          if (toolCall.function.name === 'order_placement' && executionResult.success) {
            void this.captureWonChat(businessId, conversationId, 'ORDER');
          }

          if (toolCall.function.name === 'appointment_booking' && executionResult.success) {
            void this.captureWonChat(businessId, conversationId, 'APPOINTMENT');
            customerAppointmentCardText = this.buildCustomerAppointmentCard({
              businessName: business.name,
              businessPhone: String(profileContact.phone || businessSettings.phone || ''),
              timezone: business.timezone || 'Asia/Kolkata',
              args: parsedArgs,
              customerFallbackName: conversation.contact?.name || message.senderName || 'Valued Customer',
              resultData: executionResult.data,
              cardType: 'BOOKED',
            });
            pendingOwnerAppointmentAlert = {
              businessId,
              businessName: business.name,
              savedPhone: String(profileContact.phone || businessSettings.phone || ''),
              timezone: business.timezone || 'Asia/Kolkata',
              args: parsedArgs,
              customerFallbackPhone: conversation.contact?.phone || message.senderExternalId,
              customerFallbackName: conversation.contact?.name || message.senderName || 'Customer',
              resultData: executionResult.data,
              cardType: 'BOOKED',
            };
          }

          if (toolCall.function.name === 'reschedule_appointment' && executionResult.success) {
            customerAppointmentCardText = this.buildCustomerAppointmentCard({
              businessName: business.name,
              businessPhone: String(profileContact.phone || businessSettings.phone || ''),
              timezone: business.timezone || 'Asia/Kolkata',
              args: parsedArgs,
              customerFallbackName: conversation.contact?.name || message.senderName || 'Valued Customer',
              resultData: executionResult.data,
              cardType: 'RESCHEDULED',
            });
            pendingOwnerAppointmentAlert = {
              businessId,
              businessName: business.name,
              savedPhone: String(profileContact.phone || businessSettings.phone || ''),
              timezone: business.timezone || 'Asia/Kolkata',
              args: parsedArgs,
              customerFallbackPhone: conversation.contact?.phone || message.senderExternalId,
              customerFallbackName: conversation.contact?.name || message.senderName || 'Customer',
              resultData: executionResult.data,
              cardType: 'RESCHEDULED',
            };
          }

          if (toolCall.function.name === 'cancel_appointment' && executionResult.success) {
            customerAppointmentCardText = this.buildCustomerAppointmentCard({
              businessName: business.name,
              businessPhone: String(profileContact.phone || businessSettings.phone || ''),
              timezone: business.timezone || 'Asia/Kolkata',
              args: parsedArgs,
              customerFallbackName: conversation.contact?.name || message.senderName || 'Valued Customer',
              resultData: executionResult.data,
              cardType: 'CANCELLED',
            });
            pendingOwnerAppointmentAlert = {
              businessId,
              businessName: business.name,
              savedPhone: String(profileContact.phone || businessSettings.phone || ''),
              timezone: business.timezone || 'Asia/Kolkata',
              args: parsedArgs,
              customerFallbackPhone: conversation.contact?.phone || message.senderExternalId,
              customerFallbackName: conversation.contact?.name || message.senderName || 'Customer',
              resultData: executionResult.data,
              cardType: 'CANCELLED',
            };
          }

          if (toolCall.function.name === 'generate_upi_payment' && executionResult.success) {
            const upiData = (executionResult.data || {}) as Record<string, any>;
            const amount = Number(upiData.amount || parsedArgs.amount || 0);
            const upiId = String(upiData.upiId || businessSettings.upiId || '').trim();
            if (upiId && amount > 0) {
              const note = String(upiData.note || parsedArgs.note || 'Payment').trim();
              const upiLink =
                typeof upiData.upiLink === 'string' && upiData.upiLink.startsWith('upi://')
                  ? upiData.upiLink
                  : buildUpiPaymentLink({
                      upiId,
                      businessName: business.name,
                      amount,
                      note,
                    });
              pendingUpiQr = {
                upiLink,
                amount,
                note,
                businessName: business.name,
                upiId,
              };
            }
          }

          if (
            toolCall.function.name === 'price_quote' &&
            executionResult.success &&
            message.channelType === 'WHATSAPP'
          ) {
            const quoteData = (executionResult.data || {}) as Record<string, any>;
            const items = Array.isArray(quoteData.items) ? quoteData.items : [];
            if (items.length > 0) {
              pendingQuotationPdf = {
                quoteId: this.formatShortBookingRef(quoteData.id),
                customerName: String(quoteData.customerName || conversation.contact?.name || 'Valued Customer'),
                customerPhone: String(quoteData.customerPhone || conversation.contact?.phone || message.senderExternalId || ''),
                items: items.map((it: any) => ({
                  description: String(it.description || 'Item'),
                  quantity: Number(it.quantity || 1),
                  unitPrice: Number(it.unitPrice || 0),
                  total: Number(it.subtotal ?? Number(it.quantity || 1) * Number(it.unitPrice || 0)),
                })),
                notes: quoteData.notes ? String(quoteData.notes) : undefined,
              };
            }
          }

          if (toolCall.function.name === 'send_media_asset' && executionResult.success) {
            const mediaData = (executionResult.data || {}) as Record<string, any>;
            const assetsList = Array.isArray(mediaData.assets)
              ? mediaData.assets
              : mediaData.url && mediaData.type
                ? [mediaData]
                : [];
            for (const item of assetsList.slice(0, 2)) {
              if (!item?.url) continue;
              const alreadyQueued = pendingMediaAssets.some((a) => a.url === String(item.url));
              if (alreadyQueued || pendingMediaAssets.length >= 2) continue;
              pendingMediaAssets.push({
                type: String(item.type).toUpperCase() === 'IMAGE' ? 'IMAGE' : 'PDF',
                title: String(item.title || 'Attachment'),
                url: String(item.url),
                fileName: String(item.fileName || 'document.pdf'),
                mimeType: String(item.mimeType || 'application/pdf'),
                caption: item.caption ? String(item.caption) : undefined,
              });
            }
          }

          // Append tool execution response
          chatMessages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(executionResult),
          });
        }

        // Re-invoke Nemotron with toolChoice: 'none' so it always produces a final customer reply.
        aiResponse = await this.nemotron.generateTextResponse({
          messages: chatMessages,
          tools: enabledTools,
          toolChoice: 'none',
          temperature: 0.25,
          maxTokens: 450,
        });

        if (handoffTriggered) {
          this.logger.log(
            `[Worker] Human handoff completed for conversation ${conversationId}.`
          );
        }
      }

      finalReplyText = this.humanizeReplyText(aiResponse.content || '');

      // Anti-hallucination guard: if the AI claimed a NEW appointment was confirmed
      // without actually invoking `appointment_booking` in this turn, force one tool-retry.
      const claimsAppointmentConfirmed =
        /\b(appointment\s+(is\s+)?confirmed|booking\s+(is\s+)?confirmed|appointment\s+booked|booking\s+id\s*[:#])/i.test(
          finalReplyText,
        );
      const isAskingForConfirmationCopy =
        /\b(phir\s*se|again|resend|dobara|repeat|delete)\b/i.test(rawCustomerTypedText || '');
      if (
        claimsAppointmentConfirmed &&
        !customerAppointmentCardText &&
        !isAskingForConfirmationCopy &&
        enabledToolNames.has('appointment_booking')
      ) {
        this.logger.warn(
          `[Worker] AI claimed appointment confirmation WITHOUT calling appointment_booking on conversation ${conversationId}; forcing tool call retry.`,
        );
        try {
          const retryMessages: ChatMessage[] = [
            ...chatMessages,
            {
              role: 'user',
              content:
                'IMPORTANT: Do NOT write "Appointment Confirmed" or copy any previous Booking ID. Call the `appointment_booking` tool RIGHT NOW using the customer name, phone, service, and the newly requested date/time from this conversation.',
            },
          ];
          const retryResp = await this.nemotron.generateTextResponse({
            model: this.nemotron.smartModel,
            messages: retryMessages,
            tools: enabledTools.filter((t) => t.function.name === 'appointment_booking'),
            toolChoice: { type: 'function', function: { name: 'appointment_booking' } },
            temperature: 0.1,
            maxTokens: 400,
          });
          const retryCalls = (retryResp.toolCalls || []).filter(
            (tc): tc is Extract<typeof tc, { type: 'function' }> => tc.type === 'function',
          );
          for (const toolCall of retryCalls) {
            if (toolCall.function.name !== 'appointment_booking') continue;
            const parsedArgs = JSON.parse(toolCall.function.arguments || '{}');
            const executionResult = await this.toolExecutor.execute(
              'appointment_booking',
              parsedArgs,
              {
                businessId,
                conversationId,
                contactId: conversation.contactId,
                db: this.prisma,
              },
            );
            if (executionResult.success) {
              void this.captureWonChat(businessId, conversationId, 'APPOINTMENT');
              customerAppointmentCardText = this.buildCustomerAppointmentCard({
                businessName: business.name,
                businessPhone: String(profileContact.phone || businessSettings.phone || ''),
                timezone: business.timezone || 'Asia/Kolkata',
                args: parsedArgs,
                customerFallbackName: conversation.contact?.name || message.senderName || 'Valued Customer',
                resultData: executionResult.data,
              });
              pendingOwnerAppointmentAlert = {
                businessId,
                businessName: business.name,
                savedPhone: String(profileContact.phone || businessSettings.phone || ''),
                timezone: business.timezone || 'Asia/Kolkata',
                args: parsedArgs,
                customerFallbackPhone: conversation.contact?.phone || message.senderExternalId,
                customerFallbackName: conversation.contact?.name || message.senderName || 'Customer',
                resultData: executionResult.data,
              };
              finalReplyText = 'Done! Aapka naya appointment confirm ho gaya hai.';
            } else {
              finalReplyText = executionResult.message;
            }
          }
        } catch (retryErr: any) {
          this.logger.warn(
            `[Worker] Forced appointment_booking retry failed: ${retryErr?.message}`,
          );
          finalReplyText =
            'Please ek baar apna naam, service, date, time aur phone number confirm kar dein taaki main naya slot properly book kar sakun.';
        }
      }

      if (!finalReplyText) {
        const retryResponse = await this.nemotron.generateTextResponse({
          messages: [
            ...chatMessages,
            {
              role: 'user',
              content:
                'Send one short, warm, plain-text WhatsApp reply to the customer strictly based on the business details above. Do not use any markdown or asterisks.',
            },
          ],
          toolChoice: 'none',
          temperature: 0.25,
          maxTokens: 300,
        });
        finalReplyText = this.humanizeReplyText(retryResponse.content || '');
      }
    } catch (aiError: any) {
      const safeAiError = aiError?.status
        ? `HTTP ${aiError.status}`
        : String(aiError?.code || 'AI provider error');
      this.logger.error(
        `[Worker] AI generation failed for conversation ${conversationId} (${safeAiError})`,
      );

      // Check if this error is retryable and we haven't reached max BullMQ attempts
      const maxAttempts = jobMeta.maxAttempts;
      const isLastAttempt = jobMeta.attemptsMade >= maxAttempts - 1;
      const isQuotaOrAuthError =
        aiError?.status === 401 ||
        aiError?.status === 403 ||
        aiError?.status === 402 ||
        (aiError?.status === 429 && isLastAttempt) ||
        aiError?.code === 'configuration_error';

      if (!isLastAttempt && !isQuotaOrAuthError) {
        // Allow BullMQ to retry with backoff for transient issues
        this.logger.warn(
          `[Worker] Retrying message job ${jobMeta.jobId} (attempt ${jobMeta.attemptsMade + 1}/${maxAttempts}) after error.`
        );
        throw aiError;
      }

      // GRACEFUL FALLBACK: On quota exhaustion, auth failure, or final retry exhaustion,
      // never leave customer hanging. Deliver business fallback message & trigger human handoff.
      const fallbackText =
        businessSettings.fallbackMessage ||
        profile?.fallbackMessage ||
        'Thank you for reaching out! We are currently experiencing higher inquiry volume. Our team has received your message and an agent will reply directly to you shortly.';

      this.logger.warn(
        `[Worker] Triggering graceful fallback and human handoff for conversation ${conversationId}`
      );

      // 1. Mark conversation as TAKEN_OVER
      const takeoverUpdate = await this.prisma.conversation.updateMany({
        where: { id: conversationId, businessId },
        data: {
          humanTakeover: true,
          status: 'TAKEN_OVER',
          metadata: {
            ...((conversation.metadata as Record<string, unknown>) || {}),
            fallbackTriggered: true,
            fallbackReason: safeAiError,
            fallbackAt: new Date().toISOString(),
          } as any,
        },
      });
      if (takeoverUpdate.count !== 1) return { skipped: true, reason: 'Conversation tenant changed or was removed' };

      // 2. Alert admin dashboard
      this.realtimeGateway.emitHumanTakeoverAlert(businessId, {
        conversationId,
        urgency: 'HIGH',
        reason: `AI service constrained (${safeAiError})`,
        message: 'AI service unavailable. An automated fallback reply was sent. Please take over this chat.',
      });

      // 3. Send fallback message to customer
      await this.sendOutboundResponse(
        businessId,
        conversationId,
        channelId,
        message,
        fallbackText
      );

      return {
        fallbackTriggered: true,
        conversationId,
      };
    }
    if (!finalReplyText) {
      this.logger.warn('[Worker] Nemotron returned empty content after processing.');
      return { skipped: true, reason: 'Empty LLM response' };
    }

    // =========================================================================
    // STEP 4, 5, 6: Save DB record, Dispatch outbound message, Emit socket event
    // =========================================================================
    const latestConversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, businessId, channelId },
      select: { humanTakeover: true, status: true },
    });
    if (!latestConversation || latestConversation.humanTakeover || latestConversation.status === 'TAKEN_OVER') {
      return { skipped: true, reason: 'Human takeover activated while AI was processing' };
    }

    // Deterministic intent safety net: check ONLY the customer's actual typed text
    // (NOT system placeholders like "[Customer attached an image...]" or "[IMAGE]").
    if (
      pendingMediaAssets.length === 0 &&
      allowMediaCatalogThisTurn &&
      customerExplicitlyAsksForMedia
    ) {
      const matched = mediaCatalog
        .filter((item: any) => {
          const isImg = String(item.type || '').toUpperCase() === 'IMAGE';
          if (wantsImageByText && !wantsPdfByText) return isImg;
          if (wantsPdfByText && !wantsImageByText) return !isImg;
          return true;
        })
        .slice(0, 2);
      for (const item of matched) {
        if (!item?.url || !/^https:\/\//i.test(String(item.url).trim())) continue;
        const assetType: 'PDF' | 'IMAGE' =
          String(item.type || '').toUpperCase() === 'IMAGE' ? 'IMAGE' : 'PDF';
        const title = String(item.title || 'Attachment').trim();
        pendingMediaAssets.push({
          type: assetType,
          title,
          url: String(item.url).trim(),
          fileName: `${title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.${assetType === 'PDF' ? 'pdf' : 'jpg'}`,
          mimeType: assetType === 'PDF' ? 'application/pdf' : 'image/jpeg',
          caption: undefined,
        });
      }
      if (pendingMediaAssets.length > 0) {
        this.logger.log(
          `[Worker] Deterministic media intent matched ${pendingMediaAssets.length} asset(s) for "${rawCustomerTypedText.slice(0, 60)}"`,
        );
      }
    }

    // Detect bare catalog-title hallucinations (e.g. "ASAYLESTECH CATALOGUE IMAGE")
    const normalizedReply = finalReplyText.trim().toLowerCase().replace(/\s+/g, ' ');
    const isBareCatalogTitle = mediaCatalog.some((item: any) => {
      const t = String(item.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
      return t && (normalizedReply === t || (normalizedReply.length <= t.length + 12 && normalizedReply.includes(t)));
    });
    const isShortSendAnnouncement =
      pendingMediaAssets.length > 0 &&
      finalReplyText.length <= 140 &&
      (isBareCatalogTitle ||
        /\b(bhej raha|bhej rahi|bhej diya|bhej di|sending|sent it|here is|attached|catalogue|catalog|pdf|image|photo)\b/i.test(finalReplyText));

    // If the model hallucinated a bare catalog title when NO file should be sent,
    // regenerate a real natural answer focused strictly on the customer's message/photo.
    if (isBareCatalogTitle && pendingMediaAssets.length === 0) {
      this.logger.warn(
        `[Worker] Suppressed bare catalog title hallucination ("${finalReplyText}") on conversation ${conversationId}; regenerating natural reply.`,
      );
      try {
        const cleanRetry = await this.nemotron.generateTextResponse({
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `${effectiveUserPrompt}\n\n(Reply naturally about what the customer actually shared or asked. Do NOT output any file name or catalog title.)`,
            },
          ],
          toolChoice: 'none',
          temperature: 0.3,
          maxTokens: 350,
        });
        const retryText = this.humanizeReplyText(cleanRetry.content || '');
        if (retryText) finalReplyText = retryText;
      } catch {
        finalReplyText = 'Haan batao, iske baare me kya jaanna chahte ho?';
      }
    }

    // When sending PDFs/images, skip bare catalog titles and "Sending you..." announcements
    // so the customer receives ONLY the clean native file/photo bubble (zero extra text!).
    if (!isShortSendAnnouncement && finalReplyText) {
      await this.sendOutboundResponse(
        businessId,
        conversationId,
        channelId,
        message,
        finalReplyText
      );
    }

    // Send stylish Appointment Confirmation Card directly to the customer (preserving WhatsApp formatting).
    if (customerAppointmentCardText) {
      await this.sendOutboundCard(
        businessId,
        conversationId,
        channelId,
        message,
        customerAppointmentCardText,
        'appointment_card',
      );
    }

    // Sequentially notify business owner AFTER customer messages finish so Baileys
    // Signal-key transactions never collide on concurrent sends.
    if (pendingOwnerHandoffAlert) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await this.notifyBusinessOfHumanHandoff(pendingOwnerHandoffAlert);
    }
    if (pendingOwnerAppointmentAlert) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await this.notifyBusinessOfAppointment(pendingOwnerAppointmentAlert);
    }

    // Dispatch up to 2 pre-approved PDFs / Images requested via send_media_asset tool.
    if (pendingMediaAssets.length > 0 && message.channelType === 'WHATSAPP') {
      const toSend = pendingMediaAssets.slice(0, 2);
      for (let i = 0; i < toSend.length; i++) {
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
        await this.sendOutboundMediaAsset(
          businessId,
          conversationId,
          channelId,
          message,
          toSend[i]!,
        );
      }
    }

    // Dispatch branded Quotation PDF if price_quote succeeded on WhatsApp.
    if (pendingQuotationPdf && message.channelType === 'WHATSAPP') {
      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const pdfBuffer = generateQuotationPdfBuffer({
          quoteId: pendingQuotationPdf.quoteId,
          businessName: business.name,
          businessPhone: String(profileContact.phone || businessSettings.phone || ''),
          businessEmail: String(profileContact.email || businessSettings.email || ''),
          businessAddress: String(profile?.address || businessSettings.address || ''),
          gstin: typeof businessSettings.gstin === 'string' ? businessSettings.gstin.trim() : undefined,
          customerName: pendingQuotationPdf.customerName,
          customerPhone: pendingQuotationPdf.customerPhone,
          items: pendingQuotationPdf.items,
          discountLabel:
            typeof businessSettings.discountLabel === 'string'
              ? businessSettings.discountLabel.trim()
              : undefined,
          discountAmount: Number(businessSettings.discountAmount || 0) || undefined,
          gstPercent: Number(businessSettings.gstPercent || 0) || undefined,
          notes: pendingQuotationPdf.notes,
        });
        const fileName = `Quotation_${pendingQuotationPdf.quoteId.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
        await this.whatsAppService.sendDocumentBuffer(
          businessId,
          message.senderExternalId,
          pdfBuffer,
          fileName,
          'application/pdf',
          `Quotation ${pendingQuotationPdf.quoteId} - ${business.name}`,
        );
      } catch (err: any) {
        this.logger.warn(`Failed to send quotation PDF: ${err?.message}`);
      }
    }

    // Dispatch dynamic UPI Payment QR + tappable link if generate_upi_payment succeeded.
    if (pendingUpiQr && message.channelType === 'WHATSAPP') {
      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const qrBuffer = await generateUpiQrBuffer(pendingUpiQr.upiLink);
        const caption = [
          `*${pendingUpiQr.businessName}*`,
          `Amount: *Rs ${pendingUpiQr.amount.toFixed(2)}*`,
          `UPI ID: ${pendingUpiQr.upiId}`,
          pendingUpiQr.note ? `Note: ${pendingUpiQr.note}` : '',
          '',
          `Tap to pay: ${pendingUpiQr.upiLink}`,
        ]
          .filter(Boolean)
          .join('\n');
        await this.whatsAppService.sendImageBuffer(
          businessId,
          message.senderExternalId,
          qrBuffer,
          caption,
        );
      } catch (err: any) {
        this.logger.warn(`Failed to send UPI QR image: ${err?.message}`);
      }
    }

    return {
      success: true,
      conversationId,
      outboundLength: finalReplyText.length,
    };
  }

  private selectRelevantReferenceChats(
    businessSettings: Record<string, any>,
    query: string,
  ): Array<{ label?: string; customerMessage?: string; staffReply?: string; snippet?: string }> {
    const manual = Array.isArray(businessSettings.sampleChats)
      ? businessSettings.sampleChats
          .filter((c: any) => c && (c.customerMessage || c.staffReply))
          .map((c: any) => ({
            label: c.label ? String(c.label) : undefined,
            customerMessage: String(c.customerMessage || ''),
            staffReply: String(c.staffReply || ''),
            haystack: `${c.label || ''} ${c.customerMessage || ''} ${c.staffReply || ''}`.toLowerCase(),
          }))
      : [];
    const won = Array.isArray(businessSettings.wonChats)
      ? businessSettings.wonChats
          .filter((c: any) => c && typeof c.snippet === 'string' && c.snippet.trim())
          .map((c: any) => ({
            label: c.trigger ? `Won (${String(c.trigger)})` : 'Won Sale',
            snippet: String(c.snippet),
            haystack: String(c.snippet).toLowerCase(),
          }))
      : [];

    const combined = [...manual, ...won];
    if (combined.length === 0) return [];

    const tokens = (query || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter((t) => t.length >= 3);

    return combined
      .map((item, idx) => {
        const score = tokens.reduce(
          (sum, token) => sum + (item.haystack.includes(token) ? 1 : 0),
          0,
        );
        return { item, score, idx };
      })
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .slice(0, 3)
      .map(({ item }) => ({
        label: item.label,
        customerMessage: 'customerMessage' in item ? item.customerMessage : undefined,
        staffReply: 'staffReply' in item ? item.staffReply : undefined,
        snippet: 'snippet' in item ? item.snippet : undefined,
      }));
  }

  private async captureWonChat(
    businessId: string,
    conversationId: string,
    trigger: 'ORDER' | 'APPOINTMENT',
  ) {
    try {
      const messages = await this.prisma.message.findMany({
        where: { businessId, conversationId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { senderType: true, content: true, textContent: true },
      });
      messages.reverse();
      const scrubPii = (text: string) =>
        text
          .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
          .replace(/(?:\+?\d[\s-]?){8,14}/g, '[phone]')
          .trim();
      const snippet = messages
        .map((m) => {
          const text = scrubPii(String(m.content || m.textContent || ''));
          if (!text || /^\[(IMAGE|AUDIO|VIDEO|DOCUMENT)\]$/i.test(text)) return '';
          const who =
            m.senderType === 'CONTACT' || m.senderType === 'CUSTOMER'
              ? 'Customer'
              : 'Staff';
          return `${who}: ${text.slice(0, 260)}`;
        })
        .filter(Boolean)
        .slice(-8)
        .join('\n');
      if (!snippet) return;

      const business = await this.prisma.business.findUnique({
        where: { id: businessId },
        select: { settings: true },
      });
      const settings = (business?.settings as Record<string, any>) || {};
      const existingWon = Array.isArray(settings.wonChats) ? settings.wonChats : [];
      const filtered = existingWon.filter(
        (item: any) => item?.conversationId !== conversationId,
      );
      const nextWonChats = [
        {
          id: `won-${Date.now()}`,
          conversationId,
          trigger,
          snippet,
          capturedAt: new Date().toISOString(),
        },
        ...filtered,
      ].slice(0, 20);

      await this.prisma.business.update({
        where: { id: businessId },
        data: { settings: { ...settings, wonChats: nextWonChats } as any },
      });
      this.logger.log(
        `[Worker] Auto-captured won sale chat for business ${businessId} (trigger=${trigger}, total=${nextWonChats.length})`,
      );
    } catch (err: any) {
      this.logger.warn(`Failed to auto-capture won chat: ${err?.message}`);
    }
  }

  private humanizeReplyText(raw: string): string {
    return raw
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/`/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private resolveBusinessWhatsAppDigits(businessId: string, savedPhone: string): string | null {
    const rawDigits = (savedPhone || '').replace(/\D/g, '');
    const pairedDigits = this.whatsAppService.getPairedPhoneDigits(businessId);
    if (!rawDigits) {
      // Fallback to paired WhatsApp number if profile phone wasn't entered yet
      return pairedDigits || null;
    }
    if (rawDigits.length === 10) {
      const prefix =
        pairedDigits && pairedDigits.length > 10
          ? pairedDigits.slice(0, pairedDigits.length - 10)
          : '91';
      return `${prefix}${rawDigits}`;
    }
    return rawDigits;
  }

  private formatAppointmentDateTime(rawDate: unknown, timezone: string): {
    dateLabel: string;
    timeLabel: string;
  } {
    if (!rawDate) {
      return { dateLabel: 'To be confirmed', timeLabel: 'To be confirmed' };
    }
    const parsed = new Date(String(rawDate));
    if (Number.isNaN(parsed.getTime())) {
      return { dateLabel: String(rawDate), timeLabel: 'To be confirmed' };
    }
    const tz = timezone && timezone.toUpperCase() !== 'UTC' ? timezone : 'Asia/Kolkata';
    try {
      const dateLabel = new Intl.DateTimeFormat('en-IN', {
        timeZone: tz,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(parsed);
      const timeLabel = new Intl.DateTimeFormat('en-IN', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZoneName: 'short',
      }).format(parsed);
      return { dateLabel, timeLabel };
    } catch {
      return {
        dateLabel: parsed.toISOString().slice(0, 10),
        timeLabel: `${parsed.toISOString().slice(11, 16)} UTC`,
      };
    }
  }

  private formatShortBookingRef(rawId: unknown): string {
    const id = String(rawId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return id ? `#${id.slice(0, 8)}` : '#CONFIRMED';
  }

  /**
   * Encodes year, month, day, hour, and minute (in business timezone) into a
   * compact, opaque alphanumeric Booking ID so the date/time is not visibly
   * exposed while keeping every ID unique and traceable.
   */
  private formatOpaqueBookingId(rawDate: unknown, rawId: unknown, timezone: string): string {
    const parsed = rawDate ? new Date(String(rawDate)) : new Date();
    const valid = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    const tz = timezone && timezone.toUpperCase() !== 'UTC' ? timezone : 'Asia/Kolkata';

    let yymmddhhmm = 2601010000;
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        year: '2-digit',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(valid);
      const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
      yymmddhhmm = Number(`${get('year')}${get('month')}${get('day')}${get('hour')}${get('minute')}`);
    } catch {
      const iso = valid.toISOString();
      yymmddhhmm = Number(
        `${iso.slice(2, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}${iso.slice(11, 13)}${iso.slice(14, 16)}`,
      );
    }

    // Obfuscate with BigInt affine transform so the result looks like a clean random code.
    const mixed = ((BigInt(yymmddhhmm) * 7919n + 104729n) ^ 0x5a3c9e1fn) & 0xfffffffffn;
    const encodedTime = mixed.toString(36).toUpperCase().padStart(7, '0').slice(-7);
    const tail = String(rawId || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(-2)
      .padStart(2, 'X');
    return `BK-${encodedTime}${tail}`;
  }

  private buildCustomerAppointmentCard(params: {
    businessName: string;
    businessPhone: string;
    timezone: string;
    args: Record<string, any>;
    customerFallbackName: string;
    resultData?: unknown;
    cardType?: 'BOOKED' | 'RESCHEDULED' | 'CANCELLED';
  }): string {
    const data = (params.resultData || {}) as Record<string, any>;
    const cardType = params.cardType || 'BOOKED';
    const customerName = params.args.customerName || data.customerName || params.customerFallbackName;
    const service = params.args.serviceName || params.args.service || data.service || 'Consultation';
    const { dateLabel, timeLabel } = this.formatAppointmentDateTime(
      data.startTime || params.args.newStartTime || params.args.startTime,
      params.timezone,
    );
    const shortRef = this.formatShortBookingRef(data.appointmentId || data.id);
    const bookingId = this.formatOpaqueBookingId(
      data.startTime || params.args.newStartTime || params.args.startTime,
      data.appointmentId || data.id,
      params.timezone,
    );
    const contactLine = params.businessPhone ? `▸ *Support:* ${params.businessPhone}` : '';
    const headerLabel =
      cardType === 'RESCHEDULED'
        ? '│  🔄 *RESCHEDULED*   │'
        : cardType === 'CANCELLED'
          ? '│   ❌ *CANCELLED*    │'
          : '│  ✅ *BOOKING FIXED*  │';
    const introText =
      cardType === 'RESCHEDULED'
        ? 'Your appointment has been updated to the new slot below.'
        : cardType === 'CANCELLED'
          ? 'Your appointment has been cancelled as requested.'
          : 'Your appointment has been officially scheduled. Please keep this confirmation for reference.';
    const statusText =
      cardType === 'RESCHEDULED'
        ? 'Rescheduled'
        : cardType === 'CANCELLED'
          ? 'Cancelled'
          : 'Confirmed';

    return [
      '╭────────────────────╮',
      headerLabel,
      '╰────────────────────╯',
      `_${params.businessName}_`,
      '',
      `Hello *${customerName}*,`,
      introText,
      '',
      `▸ *Ref ID:* \`${shortRef}\``,
      `▸ *Booking ID:* \`${bookingId}\``,
      `▸ *Service:* ${service}`,
      `▸ *Date:* ${dateLabel}`,
      `▸ *Time:* ${timeLabel}`,
      `▸ *Status:* ${statusText}`,
      contactLine,
      '',
      '───────────────',
      cardType === 'CANCELLED'
        ? '_Reply here anytime to book a new slot._'
        : '_Reply here anytime to reschedule or cancel._',
      `_${params.businessName} • Automated Booking Desk_`,
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n')
      .trim();
  }

  private async notifyBusinessOfHumanHandoff(params: {
    businessId: string;
    businessName: string;
    savedPhone: string;
    customerName: string;
    customerPhone: string;
    reason: string;
    latestMessage: string;
  }) {
    try {
      const targetDigits = this.resolveBusinessWhatsAppDigits(
        params.businessId,
        params.savedPhone,
      );
      if (!targetDigits) {
        this.logger.warn(
          `No saved business phone for ${params.businessName}; skipping human handoff WhatsApp alert.`,
        );
        return;
      }

      const alertText = [
        '╭────────────────────╮',
        '│  🚨 *HUMAN NEEDED*  │',
        '╰────────────────────╯',
        '',
        `▸ *Business:* ${params.businessName}`,
        `▸ *Customer:* ${params.customerName}`,
        `▸ *Phone:* ${params.customerPhone}`,
        `▸ *Reason:* ${params.reason}`,
        `▸ *Last Msg:* "${params.latestMessage.slice(0, 260)}"`,
        '',
        '───────────────',
        '_AI paused for this chat. Please reply directly._',
        '_BisbBot • ASAYLES_',
      ].join('\n');

      const sent = await this.whatsAppService.sendWithMasterFallback(
        params.businessId,
        targetDigits,
        alertText,
      );
      this.logger.log(
        `Sent human handoff card via ${sent.usedSender} to ${targetDigits} (${params.businessName})`,
      );
    } catch (err: any) {
      this.logger.error(
        `Could not notify business phone about human handoff (${err?.message})`,
      );
      this.realtimeGateway.emitHumanTakeoverAlert(params.businessId, {
        urgency: 'HIGH',
        reason: 'Owner WhatsApp notification failed',
        message: err?.message || 'Could not deliver human handoff alert on WhatsApp.',
      });
    }
  }

  private async notifyBusinessOfAppointment(params: {
    businessId: string;
    businessName: string;
    savedPhone: string;
    timezone: string;
    args: Record<string, any>;
    customerFallbackPhone: string;
    customerFallbackName: string;
    resultData?: unknown;
    cardType?: 'BOOKED' | 'RESCHEDULED' | 'CANCELLED';
  }) {
    try {
      const targetDigits = this.resolveBusinessWhatsAppDigits(
        params.businessId,
        params.savedPhone,
      );
      if (!targetDigits) {
        this.logger.warn(
          `No saved business phone for ${params.businessName}; skipping appointment WhatsApp notification.`,
        );
        return;
      }

      const data = (params.resultData || {}) as Record<string, any>;
      const cardType = params.cardType || 'BOOKED';
      const customerName = params.args.customerName || data.customerName || params.customerFallbackName;
      const customerPhone = params.args.customerPhone || data.customerPhone || params.customerFallbackPhone;
      const service = params.args.serviceName || params.args.service || data.service || 'Consultation';
      const { dateLabel, timeLabel } = this.formatAppointmentDateTime(
        data.startTime || params.args.newStartTime || params.args.startTime,
        params.timezone,
      );
      const shortRef = this.formatShortBookingRef(data.appointmentId || data.id);
      const bookingId = this.formatOpaqueBookingId(
        data.startTime || params.args.newStartTime || params.args.startTime,
        data.appointmentId || data.id,
        params.timezone,
      );
      const notesLine = params.args.notes || params.args.reason
        ? `▸ *Notes:* ${params.args.notes || params.args.reason}`
        : '';
      const headerLabel =
        cardType === 'RESCHEDULED'
          ? '│  🔄 *RESCHEDULED*   │'
          : cardType === 'CANCELLED'
            ? '│   ❌ *CANCELLED*    │'
            : '│   🔔 *NEW BOOKING*   │';
      const statusText =
        cardType === 'RESCHEDULED'
          ? 'Rescheduled'
          : cardType === 'CANCELLED'
            ? 'Cancelled'
            : 'Confirmed';

      const alertText = [
        '╭────────────────────╮',
        headerLabel,
        '╰────────────────────╯',
        `_${params.businessName}_`,
        '',
        `▸ *Ref ID:* \`${shortRef}\``,
        `▸ *Booking ID:* \`${bookingId}\``,
        `▸ *Client:* ${customerName}`,
        `▸ *Phone:* ${customerPhone}`,
        `▸ *Service:* ${service}`,
        `▸ *Date:* ${dateLabel}`,
        `▸ *Time:* ${timeLabel}`,
        `▸ *Status:* ${statusText}`,
        notesLine,
        '',
        '───────────────',
        '_Action: Review & follow up with the client before the slot._',
        '_BisbBot • Automated Booking Desk_',
      ]
        .filter((line) => line !== '')
        .join('\n');

      this.logger.log(
        `Sending appointment booking card for ${params.businessName} to owner WhatsApp ${targetDigits}...`,
      );
      const sent = await this.whatsAppService.sendWithMasterFallback(
        params.businessId,
        targetDigits,
        alertText,
      );
      this.logger.log(
        `Sent appointment booking card via ${sent.usedSender} to ${targetDigits} (${params.businessName}, messageId=${sent.messageId || 'n/a'})`,
      );
    } catch (err: any) {
      this.logger.error(
        `Could not notify business phone about appointment (${err?.message})`,
      );
      this.realtimeGateway.emitHumanTakeoverAlert(params.businessId, {
        urgency: 'MEDIUM',
        reason: 'Appointment owner alert failed',
        message: err?.message || 'Could not deliver appointment booking alert on WhatsApp.',
      });
    }
  }

  private async sendOutboundCard(
    businessId: string,
    conversationId: string,
    channelId: string,
    inboundMsg: NormalizedMessage,
    cardText: string,
    tag: string,
  ) {
    try {
      const outboundKey = `bisbbot:${tag}:${inboundMsg.externalId}`;
      const existing = await this.prisma.message.findFirst({
        where: { businessId, externalMessageId: outboundKey },
      });
      if (existing) return existing;

      const saved = await this.prisma.message.create({
        data: {
          businessId,
          conversationId,
          externalMessageId: outboundKey,
          senderType: 'BOT',
          content: cardText,
          direction: 'OUTBOUND',
          status: 'PENDING',
          metadata: { channelType: inboundMsg.channelType, cardTag: tag },
        },
      });

      if (inboundMsg.channelType === 'WHATSAPP') {
        await this.whatsAppService.sendText(businessId, inboundMsg.senderExternalId, cardText);
      } else if (inboundMsg.channelType === 'INSTAGRAM') {
        const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
        const accessToken = (channel?.credentials as any)?.accessToken;
        await this.instagramApi.sendText(inboundMsg.senderExternalId, cardText, accessToken);
      }

      const delivered = await this.prisma.message.update({
        where: { id: saved.id },
        data: { status: MessageStatus.SENT },
      });
      this.realtimeGateway.emitNewMessage(businessId, conversationId, delivered);
      return delivered;
    } catch (err: any) {
      this.logger.warn(`Failed to send ${tag} to customer: ${err?.message}`);
      return null;
    }
  }

  private async sendOutboundMediaAsset(
    businessId: string,
    conversationId: string,
    _channelId: string,
    inboundMsg: NormalizedMessage,
    asset: {
      type: 'PDF' | 'IMAGE';
      title: string;
      url: string;
      fileName: string;
      mimeType: string;
      caption?: string;
    },
  ) {
    try {
      const outboundKey = `bisbbot:media:${inboundMsg.externalId}:${asset.fileName}`.slice(0, 180);
      const saved = await this.prisma.message.create({
        data: {
          businessId,
          conversationId,
          externalMessageId: outboundKey,
          senderType: 'BOT',
          content: asset.caption || asset.title,
          mediaUrl: asset.url,
          mediaType: asset.type === 'PDF' ? 'document' : 'image',
          direction: 'OUTBOUND',
          status: 'PENDING',
          metadata: { channelType: 'WHATSAPP', fileName: asset.fileName },
        },
      });

      if (asset.type === 'PDF') {
        await this.whatsAppService.sendDocument(businessId, inboundMsg.senderExternalId, {
          documentUrl: asset.url,
          fileName: asset.fileName,
          mimetype: asset.mimeType,
          caption: asset.caption,
        });
      } else {
        await this.whatsAppService.sendMedia(
          businessId,
          inboundMsg.senderExternalId,
          asset.url,
          asset.caption,
        );
      }

      const delivered = await this.prisma.message.update({
        where: { id: saved.id },
        data: { status: MessageStatus.SENT },
      });
      this.realtimeGateway.emitNewMessage(businessId, conversationId, delivered);
      this.logger.log(
        `Sent ${asset.type} "${asset.title}" to ${inboundMsg.senderExternalId} (business=${businessId})`,
      );
    } catch (err: any) {
      const reason = err?.message || String(err);
      this.logger.error(
        `Failed to send ${asset.type} "${asset.title}" (url=${asset.url}) to ${inboundMsg.senderExternalId}: ${reason}`,
      );
      await this.prisma.message
        .updateMany({
          where: { businessId, externalMessageId: `bisbbot:media:${inboundMsg.externalId}:${asset.fileName}`.slice(0, 180) },
          data: { status: MessageStatus.FAILED },
        })
        .catch(() => {});
    }
  }

  /**
   * Direct keyword-scored fallback over active KnowledgeEntry rows when vector embeddings
   * are unavailable or not yet indexed.
   */
  private async loadDirectKnowledgeContext(businessId: string, query: string) {
    const entries = await this.prisma.knowledgeEntry.findMany({
      where: { businessId, isActive: true },
      orderBy: { updatedAt: 'desc' },
      take: 25,
      select: { id: true, title: true, content: true, type: true },
    });
    if (!entries.length) {
      return { chunks: [] as any[], formattedContext: '' };
    }

    const queryTokens = query
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter((token) => token.length >= 3);

    const scored = entries
      .map((entry) => {
        const haystack = `${entry.title} ${entry.content}`.toLowerCase();
        const score = queryTokens.reduce(
          (sum, token) => sum + (haystack.includes(token) ? 1 : 0),
          0,
        );
        return { entry, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ entry }) => entry);

    const formattedContext = scored
      .map(
        (entry, index) =>
          `[Source ${index + 1}: ${entry.title}${entry.type ? ` (${entry.type})` : ''}]\n${entry.content.trim().slice(0, 2500)}`,
      )
      .join('\n\n');

    return { chunks: scored, formattedContext };
  }

  /**
   * Helper to persist outbound AI message, send to channel provider, and broadcast via Socket.IO
   */
  private async sendOutboundResponse(
    businessId: string,
    conversationId: string,
    channelId: string,
    inboundMsg: NormalizedMessage,
    responseText: string
  ) {
    const outboundKey = `agencybot:${inboundMsg.externalId}`;
    const existing = await this.prisma.message.findFirst({
      where: { businessId, externalMessageId: outboundKey },
    });
    if (existing?.status === 'SENT' || existing?.status === 'DELIVERED') {
      return existing;
    }

    const savedMessage = existing || await this.prisma.message.create({
      data: {
        businessId,
        conversationId,
        externalMessageId: outboundKey,
        senderType: 'BOT',
        content: responseText,
        direction: 'OUTBOUND',
        status: 'PENDING',
        metadata: {
          channelType: inboundMsg.channelType,
          model: this.nemotron.textModel,
          createdAt: new Date().toISOString(),
        },
      },
    });

    // 2. Step 5: Send via Evolution API or Instagram Graph API
    try {
      const channel = await this.prisma.channel.findUnique({
        where: { id: channelId },
      });

      if (!channel || channel.status !== 'CONNECTED') {
        throw new Error('Messaging channel is unavailable');
      }

      if (inboundMsg.channelType === 'WHATSAPP') {
        const instanceName =
          (channel.credentials as any)?.instanceName ||
          channel.instanceName ||
          channel.name;
        if (!instanceName) throw new Error('WhatsApp instance is not configured');
        await this.whatsAppService.sendText(
          channel.businessId,
          inboundMsg.senderExternalId,
          responseText,
        );
        void this.whatsAppService.sendPresence(
          channel.businessId,
          inboundMsg.senderExternalId,
          'paused',
        );
      } else if (inboundMsg.channelType === 'INSTAGRAM') {
        const accessToken = (channel.credentials as any)?.accessToken;
        const result = await this.instagramApi.sendText(
          inboundMsg.senderExternalId,
          responseText,
          accessToken
        );
        if (!result) throw new Error('Instagram provider did not accept the message');
      }
    } catch (sendError) {
      await this.prisma.message.update({
        where: { id: savedMessage.id },
        data: { status: MessageStatus.FAILED },
      });
      this.logger.error(
        `Failed to deliver outbound message for conversation ${conversationId}; BullMQ will retry.`,

      );
      throw sendError;
    }

    const deliveredMessage = await this.prisma.message.update({
      where: { id: savedMessage.id },
      data: { status: MessageStatus.SENT },
    });
    const currentConversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, businessId },
      select: { metadata: true },
    });
    await this.prisma.conversation.updateMany({
      where: { id: conversationId, businessId },
      data: {
        lastMessageAt: new Date(),
        metadata: {
          ...((currentConversation?.metadata as Record<string, unknown>) || {}),
          lastOutboundPreview: responseText.slice(0, 80),
        } as any,
      },
    });
    this.realtimeGateway.emitNewMessage(businessId, conversationId, deliveredMessage);
  }
}
