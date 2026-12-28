import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Req,
  Res,
  Headers,
  RawBodyRequest,
  Logger,
  HttpStatus,
  HttpCode,
  ForbiddenException,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { MessageNormalizer } from './message-normalizer.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { Public } from '../../common/decorators/public.decorator.js';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly normalizer: MessageNormalizer,
    private readonly realtimeGateway: RealtimeGateway,
    @InjectQueue('messaging-queue') private readonly messageQueue: Queue
  ) {
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      const secrets = [
        this.configService.get<string>('EVOLUTION_WEBHOOK_SECRET', ''),
        this.configService.get<string>('INSTAGRAM_APP_SECRET', ''),
        this.configService.get<string>('INSTAGRAM_VERIFY_TOKEN', ''),
      ];
      if (secrets.some((secret) => secret.length < 32 || /replace|your[_-]|example|changeme|default/i.test(secret))) {
        this.logger.warn(
          'Evolution/Instagram webhook secrets are missing or weak. Those webhook endpoints will reject requests until strong 32+ char secrets are configured.',
        );
      }
    }
  }

  private assertEvolutionSignature(receivedSecret?: string) {
    const expectedSecret = this.configService.get<string>('EVOLUTION_WEBHOOK_SECRET', '');
    if (!expectedSecret || !receivedSecret) {
      throw new ForbiddenException('Webhook authentication failed');
    }

    const expected = Buffer.from(expectedSecret);
    const received = Buffer.from(receivedSecret);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new ForbiddenException('Webhook authentication failed');
    }
  }

  private assertInstagramSignature(request: RawBodyRequest<Request>) {
    const appSecret = this.configService.get<string>('INSTAGRAM_APP_SECRET', '');
    const signature = request.header('x-hub-signature-256');
    if (!appSecret || !request.rawBody || !signature?.startsWith('sha256=')) {
      throw new ForbiddenException('Webhook authentication failed');
    }

    const received = Buffer.from(signature.slice('sha256='.length), 'hex');
    const expected = createHmac('sha256', appSecret).update(request.rawBody).digest();
    if (received.length !== expected.length || !timingSafeEqual(expected, received)) {
      throw new ForbiddenException('Webhook authentication failed');
    }
  }

  private isDuplicateMessage(businessId: string, externalId?: string) {
    if (!externalId) return Promise.resolve(false);
    return this.prisma.message
      .findFirst({ where: { businessId, externalMessageId: externalId }, select: { id: true } })
      .then(Boolean);
  }

  private async persistInboundMessage(channel: any, normalized: any, metadata: Record<string, unknown> = {}) {
    return this.prisma.$transaction(async (transaction) => {
      const contact = await transaction.contact.upsert({
        where: {
          businessId_externalId: {
            businessId: channel.businessId,
            externalId: normalized.senderExternalId,
          },
        },
        create: {
          businessId: channel.businessId,
          externalId: normalized.senderExternalId,
          platformId: normalized.senderExternalId,
          platform: normalized.channelType,
          name:
            normalized.senderName ||
            (normalized.channelType === 'INSTAGRAM'
              ? `IG User ${String(normalized.senderExternalId).slice(-4)}`
              : normalized.senderExternalId),
          phone:
            normalized.channelType === 'WHATSAPP' && /^[+\d\s().-]+$/.test(normalized.senderExternalId)
              ? normalized.senderExternalId
              : null,
        },
        update: {
          name: normalized.senderName || undefined,
          lastSeenAt: normalized.timestamp,
        },
      });

      let conversation = await transaction.conversation.findFirst({
        where: {
          businessId: channel.businessId,
          channelId: channel.id,
          contactId: contact.id,
        },
      });
      if (!conversation) {
        conversation = await transaction.conversation.create({
          data: {
            businessId: channel.businessId,
            channelId: channel.id,
            contactId: contact.id,
            platform: normalized.channelType,
            status: 'OPEN',
            lastMessageAt: normalized.timestamp,
            unreadCount: 0,
          },
        });
      }

      const savedMessage = await transaction.message.create({
        data: {
          conversationId: conversation.id,
          businessId: channel.businessId,
          externalMessageId: normalized.externalId || null,
          senderType: 'CONTACT',
          content: normalized.text || `[${normalized.contentType}]`,
          mediaUrl: normalized.media?.url || null,
          mediaType: normalized.contentType !== 'TEXT' ? normalized.contentType : null,
          direction: 'INBOUND',
          status: 'DELIVERED',
          createdAt: normalized.timestamp,
          metadata: { ...metadata, externalId: normalized.externalId } as any,
        },
      });

      const updatedConversation = await transaction.conversation.update({
        where: { id: conversation.id },
        data: {
          lastMessageAt: normalized.timestamp,
          unreadCount: { increment: 1 },
        },
      });

      return { conversation: updatedConversation, message: savedMessage };
    });
  }

  private async enqueueInboundMessage(
    jobName: string,
    channel: any,
    normalized: any,
    conversationId: string,
    messageId: string,
  ) {
    try {
      await this.messageQueue.add(
        jobName,
        {
          message: normalized,
          conversationId,
          channelId: channel.id,
          businessId: channel.businessId,
        },
        {
          jobId: createHash('sha256')
            .update(`${channel.id}:${normalized.externalId || messageId}`)
            .digest('hex'),
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    } catch (error) {
      // Let the provider retry if Redis refused the job; otherwise a stored message
      // could be permanently skipped by the webhook de-duplication check.
      await this.prisma.$transaction(async (transaction) => {
        await transaction.message.deleteMany({ where: { id: messageId, businessId: channel.businessId } });
        await transaction.conversation.updateMany({
          where: { id: conversationId, businessId: channel.businessId, unreadCount: { gt: 0 } },
          data: { unreadCount: { decrement: 1 } },
        });
      });
      throw error;
    }
  }

  // =========================================================================
  // WHATSAPP (EVOLUTION API) INBOUND WEBHOOK
  // =========================================================================

  @Public()
  @Post('whatsapp/:instanceName')
  @HttpCode(HttpStatus.OK)
  async handleWhatsAppWebhook(
    @Param('instanceName') instanceName: string,
    @Headers('x-evolution-webhook-secret') webhookSecret: string,
    @Body() body: Record<string, any>
  ) {
    this.assertEvolutionSignature(webhookSecret);
    this.logger.log(`Received authenticated WhatsApp webhook for instance: ${instanceName}`);

    // 1. Identify Channel by instanceName
    const channel = await this.prisma.channel.findFirst({
      where: {
        type: 'WHATSAPP',
        OR: [
          { name: instanceName },
          { instanceName },
          { credentials: { path: '$.instanceName', equals: instanceName } },
        ],
      },
      include: { business: true },
    });

    if (!channel) {
      this.logger.warn(`No active channel found for WhatsApp instance "${instanceName}"`);
      return { status: 'channel_not_found' };
    }

    // 2. Normalize payload
    const normalized = this.normalizer.normalizeWhatsAppPayload(
      body,
      channel.id,
      channel.businessId
    );

    if (!normalized || normalized.isFromMe) {
      return { status: 'ignored_outbound_or_invalid' };
    }
    if (await this.isDuplicateMessage(channel.businessId, normalized.externalId)) {
      return { status: 'duplicate_ignored' };
    }

    // Persist contact, conversation and message atomically. The unique external ID
    // catches webhook retries that arrive concurrently after the fast pre-check.
    let persisted: { conversation: any; message: any };
    try {
      persisted = await this.persistInboundMessage(channel, normalized, {
        rawType: body.event || 'messages.upsert',
      });
    } catch (error: any) {
      if (error?.code === 'P2002') return { status: 'duplicate_ignored' };
      throw error;
    }
    const { conversation, message: savedInboundMsg } = persisted;

    // Enqueue first so a Redis outage leaves no deduplication record behind.
    await this.enqueueInboundMessage(
      'process-inbound-whatsapp',
      channel,
      normalized,
      conversation.id,
      savedInboundMsg.id,
    );
    this.realtimeGateway.emitNewMessage(channel.businessId, conversation.id, savedInboundMsg);

    return { status: 'enqueued', messageId: savedInboundMsg.id };
  }

  // =========================================================================
  // INSTAGRAM (META GRAPH API) WEBHOOKS
  // =========================================================================

  /**
   * Meta Webhook Verification challenge
   */
  @Public()
  @Get('instagram')
  verifyInstagramWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response
  ) {
    const expectedToken = this.configService.get<string>('INSTAGRAM_VERIFY_TOKEN', '');
    const expected = Buffer.from(expectedToken);
    const received = Buffer.from(token || '');
    const validToken =
      expected.length > 0 &&
      expected.length === received.length &&
      timingSafeEqual(expected, received);

    if (mode === 'subscribe' && validToken && challenge) {
      this.logger.log('Meta Instagram webhook challenge verified successfully.');
      return res.status(HttpStatus.OK).send(challenge);
    }

    this.logger.warn('Instagram webhook verification failed');
    throw new ForbiddenException('Verification token mismatch');
  }

  /**
   * Inbound Instagram DM event handler
   */
  @Public()
  @Post('instagram')
  @HttpCode(HttpStatus.OK)
  async handleInstagramWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Body() body: Record<string, any>
  ) {
    this.assertInstagramSignature(request);
    if (body.object !== 'instagram' || !Array.isArray(body.entry)) {
      return { status: 'not_an_instagram_event' };
    }

    const entries = body.entry || [];
    for (const entry of entries) {
      const pageId = entry.id;
      const channel = await this.prisma.channel.findFirst({
        where: {
          type: 'INSTAGRAM',
          OR: [
            { credentials: { path: '$.pageId', equals: pageId } },
            { credentials: { path: '$.instagramId', equals: pageId } },
          ],
        },
      });

      if (!channel) {
        this.logger.warn(`No Instagram channel found matching pageId ${pageId}`);
        continue;
      }

      const events = Array.isArray(entry.messaging) ? entry.messaging : [];
      for (const event of events) {
        const normalized = this.normalizer.normalizeInstagramPayload(
          { ...entry, messaging: [event] },
          channel.id,
          channel.businessId,
        );
        if (!normalized) continue;
        if (await this.isDuplicateMessage(channel.businessId, normalized.externalId)) continue;

        let persisted: { conversation: any; message: any };
        try {
          persisted = await this.persistInboundMessage(channel, normalized);
        } catch (error: any) {
          if (error?.code === 'P2002') continue;
          throw error;
        }
        const { conversation, message: savedInboundMsg } = persisted;

        await this.enqueueInboundMessage(
          'process-inbound-instagram',
          channel,
          normalized,
          conversation.id,
          savedInboundMsg.id,
        );
        this.realtimeGateway.emitNewMessage(channel.businessId, conversation.id, savedInboundMsg);
      }
    }

    return { status: 'EVENT_RECEIVED' };
  }
}
