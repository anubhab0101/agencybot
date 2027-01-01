import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { NemotronClient } from '@agencybot/ai-engine';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { SubscriptionPlan, SubscriptionStatus, ConversationStatus } from '../../common/types';

@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);
  private readonly nemotron = new NemotronClient();

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateBusinessDto) {
    const baseSlug = dto.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${baseSlug || 'biz'}-${randomBytes(4).toString('hex')}`;

    const business = await this.prisma.business.create({
      data: {
        name: dto.name,
        description: dto.description,
        slug,
        timezone: dto.timezone || 'UTC',
        industry: dto.industry,
        logo: dto.logo,
        settings: dto.settings || {},
        profile: {
          create: {
            address: dto.settings?.address,
            contactInfo: {
              phone: dto.settings?.phone,
              email: dto.settings?.email,
            },
            operatingHours: dto.settings?.operatingHours,
            tone: dto.settings?.tone || 'professional',
            aiInstructions: dto.settings?.customInstructions,
          },
        },
        agentConfig: {
          create: {
            name: `${dto.name} AI`,
            model: 'nvidia/nemotron-3.5-super',
            textModel: 'nvidia/nemotron-3.5-super',
            visionModel: 'nvidia/nemotron-3.5-super-vl',
            embeddingModel: 'nvidia/nv-embedqa-e5-v5',
            systemPrompt: `You are the customer support assistant for ${dto.name}. Answer using verified business information and hand off when uncertain.`,
            temperature: 0.3,
            isActive: true,
          },
        },
        subscriptions: {
          create: {
            plan: SubscriptionPlan.STARTER,
            status: SubscriptionStatus.TRIAL,
            currentPeriodStart: new Date(),
            currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            maxChannels: 2,
            maxConversationsPerMonth: 500,
            notes: 'CYCLE:TRIAL',
          },
        },
      },
    });

    // Trigger automatic default agent creation
    await this.triggerAgentCreation(business.id, business.name);

    return this.findOne(business.id);
  }

  async findAll(query?: { search?: string; active?: boolean }) {
    const where: any = {};

    if (query?.search) {
      where.OR = [
        { name: { contains: query.search } },
        { slug: { contains: query.search } },
        { industry: { contains: query.search } },
      ];
    }

    if (typeof query?.active === 'boolean') {
      where.active = query.active;
    }

    const businesses = await this.prisma.business.findMany({
      where,
      include: {
        profile: true,
        channels: {
          select: {
            id: true,
            type: true,
            name: true,
            status: true,
            instanceName: true,
            lastSyncAt: true,
          },
        },
        _count: {
          select: {
            channels: true,
            conversations: true,
            messages: true,
            appointments: true,
            users: true,
          },
        },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (businesses.length === 0) return businesses;

    const businessIds = businesses.map((b) => b.id);
    const takeoverCounts = await this.prisma.conversation.groupBy({
      by: ['businessId'],
      where: {
        businessId: { in: businessIds },
        OR: [{ humanTakeover: true }, { status: 'TAKEN_OVER' }],
      },
      _count: { id: true },
    });
    const takeoverByBiz = new Map(
      takeoverCounts.map((row) => [row.businessId, row._count.id]),
    );

    return businesses.map((business) => {
      const total = business._count.conversations;
      const takeovers = takeoverByBiz.get(business.id) || 0;
      const aiResolutionRate =
        total > 0
          ? Math.round((Math.max(0, total - takeovers) / total) * 1000) / 10
          : null;
      return { ...business, aiResolutionRate };
    });
  }

  async findOne(id: string) {
    const business = await this.prisma.business.findUnique({
      where: { id },
      include: {
        profile: true,
        channels: {
          select: {
            id: true,
            type: true,
            name: true,
            status: true,
            instanceName: true,
            externalAccountId: true,
            lastSyncAt: true,
          },
        },
        agentConfig: true,
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            channels: true,
            conversations: true,
            contacts: true,
            messages: true,
            appointments: true,
            users: true,
          },
        },
      },
    });

    if (!business) {
      throw new NotFoundException(`Business with ID '${id}' not found`);
    }

    const total = business._count.conversations;
    let aiResolutionRate: number | null = null;
    if (total > 0) {
      const takeovers = await this.prisma.conversation.count({
        where: {
          businessId: id,
          OR: [{ humanTakeover: true }, { status: 'TAKEN_OVER' }],
        },
      });
      aiResolutionRate =
        Math.round((Math.max(0, total - takeovers) / total) * 1000) / 10;
    }

    return { ...business, aiResolutionRate };
  }

  async update(id: string, dto: UpdateBusinessDto) {
    await this.findOne(id);

    await this.prisma.$transaction(async (transaction) => {
      const current = await transaction.business.findUnique({
        where: { id },
        select: { name: true, settings: true, profile: true },
      });
      if (!current) throw new NotFoundException(`Business with ID '${id}' not found`);

      const currentSettings = (current.settings as Record<string, any>) || {};
      const nextSettings = dto.settings === undefined
        ? currentSettings
        : { ...currentSettings, ...dto.settings };

      await transaction.business.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          timezone: dto.timezone,
          industry: dto.industry,
          logo: dto.logo,
          settings: dto.settings === undefined ? undefined : nextSettings,
          automationEnabled: dto.automationEnabled,
        },
      });

      const profilePatch: Record<string, any> = {};
      if (dto.settings && Object.prototype.hasOwnProperty.call(dto.settings, 'address')) {
        profilePatch.address = dto.settings.address;
      }
      if (dto.settings && ['phone', 'email'].some((key) => Object.prototype.hasOwnProperty.call(dto.settings, key))) {
        profilePatch.contactInfo = {
          ...((current.profile?.contactInfo as Record<string, any>) || {}),
          ...(dto.settings.phone !== undefined ? { phone: dto.settings.phone } : {}),
          ...(dto.settings.email !== undefined ? { email: dto.settings.email } : {}),
        };
      }
      if (dto.timezone !== undefined || dto.settings?.operatingHours !== undefined) {
        const hours = dto.settings?.operatingHours ?? current.profile?.operatingHours;
        profilePatch.operatingHours = hours && typeof hours === 'object'
          ? { ...(hours as Record<string, any>), timezone: dto.timezone || (hours as any).timezone || currentSettings.timezone || 'UTC' }
          : hours;
      }
      if (dto.settings?.tone !== undefined) profilePatch.tone = dto.settings.tone;
      if (dto.settings?.customInstructions !== undefined) profilePatch.aiInstructions = dto.settings.customInstructions;
      if (dto.settings?.policies !== undefined) profilePatch.policies = dto.settings.policies;
      if (dto.settings?.greetingMessage !== undefined) profilePatch.greetingMessage = dto.settings.greetingMessage;
      if (dto.settings?.fallbackMessage !== undefined) profilePatch.fallbackMessage = dto.settings.fallbackMessage;
      if (dto.settings?.humanHandoffMessage !== undefined) profilePatch.humanHandoffMessage = dto.settings.humanHandoffMessage;

      if (Object.keys(profilePatch).length > 0) {
        await transaction.businessProfile.upsert({
          where: { businessId: id },
          create: { businessId: id, ...profilePatch },
          update: profilePatch,
        });
      }

      if (dto.name !== undefined || dto.settings?.customInstructions !== undefined) {
        const agentName = dto.name || current.name;
        const instructions = dto.settings?.customInstructions ?? currentSettings.customInstructions;
        await transaction.agentConfig.updateMany({
          where: { businessId: id },
          data: {
            ...(dto.name !== undefined ? { name: `${agentName} AI` } : {}),
            ...(instructions !== undefined
              ? { systemPrompt: `You are the customer support assistant for ${agentName}. Follow these business instructions: ${instructions}` }
              : {}),
          },
        });
      }
    });

    return this.findOne(id);
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.business.delete({
      where: { id },
    });
  }

  async toggleActive(id: string, active: boolean) {
    await this.findOne(id);
    return this.prisma.business.update({
      where: { id },
      data: { active, isActive: active },
    });
  }

  async toggleAutomation(id: string, automationEnabled: boolean) {
    await this.findOne(id);
    return this.prisma.business.update({
      where: { id },
      data: { automationEnabled },
    });
  }

  async getBusinessStats(id: string) {
    await this.findOne(id);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [
      totalConversations,
      openConversations,
      humanTakeoverConversations,
      totalContacts,
      activeChannels,
      messagesToday,
    ] = await Promise.all([
      this.prisma.conversation.count({ where: { businessId: id } }),
      this.prisma.conversation.count({
        where: { businessId: id, status: ConversationStatus.OPEN },
      }),
      this.prisma.conversation.count({
        where: { businessId: id, humanTakeover: true },
      }),
      this.prisma.contact.count({ where: { businessId: id } }),
      this.prisma.channel.count({
        where: { businessId: id, status: 'CONNECTED' },
      }),
      this.prisma.message.count({
        where: {
          conversation: { businessId: id },
          createdAt: { gte: today },
        },
      }),
    ]);

    const aiResolutionRate =
      totalConversations > 0
        ? Math.round(
            (Math.max(0, totalConversations - humanTakeoverConversations) /
              totalConversations) *
              1000,
          ) / 10
        : null;

    return {
      businessId: id,
      totalConversations,
      openConversations,
      humanTakeoverConversations,
      aiResolutionRate,
      totalContacts,
      activeChannels,
      messagesToday,
    };
  }

  async verifyBusinessDetails(id: string) {
    const business = await this.findOne(id);
    const kbEntries = await this.prisma.knowledgeEntry.findMany({
      where: { businessId: id, isActive: true },
      select: { title: true, type: true, content: true },
      take: 30,
    });

    const settings = (business.settings as Record<string, any>) || {};
    const profileContact = (business.profile?.contactInfo as Record<string, any>) || {};
    const phone = profileContact.phone || settings.phone || '';
    const email = profileContact.email || settings.email || '';
    const address = business.profile?.address || settings.address || '';
    const operatingHours = business.profile?.operatingHours || settings.operatingHours || null;
    const customInstructions =
      settings.customInstructions || business.profile?.aiInstructions || '';

    const missingCritical: string[] = [];
    if (!business.description || business.description.trim().length < 25) {
      missingCritical.push('Add a clear business description (at least 1–2 sentences about what you sell/offer).');
    }
    if (!phone) missingCritical.push('Add a customer service / owner WhatsApp phone number for alerts & handoffs.');
    if (!email) missingCritical.push('Add a support email address.');
    if (!address) missingCritical.push('Add business address or service location/delivery area.');
    if (!operatingHours) missingCritical.push('Configure operating hours so the AI knows when you are open.');
    if (kbEntries.length === 0) {
      missingCritical.push('Add at least 1 Knowledge Base entry (FAQs, products, prices, or policies).');
    }

    const kbSummary = kbEntries.length
      ? kbEntries.map((e) => `- [${e.type}] ${e.title} (${e.content.length} chars)`).join('\n')
      : 'None added yet.';

    const prompt = [
      'You are an AI setup auditor for a WhatsApp & Instagram customer support bot.',
      'Review this business profile and return ONLY valid JSON (no markdown code fences) with this exact shape:',
      '{"score": number_0_to_100, "summary": "short Hinglish/English summary", "missingCritical": ["..."], "suggestions": [{"area": "Pricing | Products | Policies | Tone | Hours | Contact | FAQ", "recommendation": "...", "example": "..."}], "readyForLiveChat": boolean}',
      '',
      `Business Name: ${business.name}`,
      `Industry: ${business.industry || 'Not set'}`,
      `Description: ${business.description || 'Not set'}`,
      `Phone: ${phone || 'Not set'}`,
      `Email: ${email || 'Not set'}`,
      `Address: ${address || 'Not set'}`,
      `Timezone: ${business.timezone || 'Not set'}`,
      `Tone: ${settings.tone || business.profile?.tone || 'Not set'}`,
      `Default Language: ${business.profile?.defaultLanguage || 'Not set'}`,
      `Custom AI Instructions: ${customInstructions || 'Not set'}`,
      `Operating Hours Set: ${operatingHours ? 'Yes' : 'No'}`,
      `Knowledge Base Entries (${kbEntries.length}):`,
      kbSummary,
    ].join('\n');

    try {
      const result = await this.nemotron.generateTextResponse({
        messages: [
          {
            role: 'system',
            content: 'Output strictly valid JSON only. Be practical, specific, and concise.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        maxTokens: 700,
      });

      const raw = (result.content || '').trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          score: Math.max(0, Math.min(100, Number(parsed.score) || 50)),
          summary: String(parsed.summary || 'Business details reviewed.'),
          missingCritical: Array.isArray(parsed.missingCritical)
            ? parsed.missingCritical.map(String)
            : missingCritical,
          suggestions: Array.isArray(parsed.suggestions)
            ? parsed.suggestions.slice(0, 6).map((s: any) => ({
                area: String(s?.area || 'General'),
                recommendation: String(s?.recommendation || ''),
                example: s?.example ? String(s.example) : undefined,
              }))
            : [],
          readyForLiveChat:
            typeof parsed.readyForLiveChat === 'boolean'
              ? parsed.readyForLiveChat
              : missingCritical.length <= 1,
        };
      }
    } catch (error: any) {
      this.logger.warn(`AI business verification fallback for ${id}: ${error?.message}`);
    }

    const baseScore = Math.max(20, 100 - missingCritical.length * 14);
    return {
      score: baseScore,
      summary:
        missingCritical.length === 0
          ? 'Profile looks solid and ready for live customer chats!'
          : `${missingCritical.length} important detail(s) missing. Adding them will significantly improve AI answers.`,
      missingCritical,
      suggestions: [
        {
          area: 'Pricing & MOQ',
          recommendation: 'Add starting prices, bulk/MOQ rules, and GST/shipping details in Knowledge Base.',
          example: 'Starter plan: ₹399/month. 1-month free trial included.',
        },
        {
          area: 'FAQs',
          recommendation: 'Add the top 10 questions your customers ask every day (delivery time, warranty, refund, payment).',
        },
        {
          area: 'Human Handoff Rules',
          recommendation: 'Specify in Custom Instructions when the AI should alert you (e.g. bulk quotes, complaints, urgent calls).',
        },
      ],
      readyForLiveChat: missingCritical.length <= 1,
    };
  }

  async triggerAgentCreation(businessId: string, businessName?: string) {
    const existing = await this.prisma.agentConfig.findFirst({
      where: { businessId },
    });

    if (existing) {
      return existing;
    }

    const name = businessName || 'Primary AI Agent';
    this.logger.log(`Provisioning default AI Agent for business ${businessId}`);

    return this.prisma.agentConfig.create({
      data: {
        businessId,
        name: 'AI Support Assistant',
        model: 'nvidia/nemotron-3.5-super',
        systemPrompt: `You are the primary customer interaction AI for ${name}. Speak concisely, courteously, and answer customer inquiries according to company policies.`,
        temperature: 0.7,
        isActive: true,
        humanTakeoverThreshold: 0.8,
      },
    });
  }
}
