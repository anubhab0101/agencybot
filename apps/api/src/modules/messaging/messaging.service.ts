import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { WhatsAppService } from '../channels/whatsapp.service.js';
import { EvolutionApiClient } from './evolution-api.client.js';
import { InstagramApiClient } from './instagram-api.client.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsAppService: WhatsAppService,
    private readonly evolutionApi: EvolutionApiClient,
    private readonly instagramApi: InstagramApiClient,
    private readonly realtimeGateway: RealtimeGateway
  ) {}

  /**
   * Send a manual outbound message from an agency operator / business owner
   */
  async sendManualReply(
    businessId: string,
    conversationId: string,
    content: string,
    senderUserId?: string
  ) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, businessId },
      include: { contact: true, channel: true },
    });

    if (!conversation) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const pendingMessage = await this.prisma.message.create({
      data: {
        conversationId,
        businessId,
        senderType: 'USER',
        senderId: senderUserId || null,
        content,
        direction: 'OUTBOUND',
        status: 'PENDING',
      },
    });

    try {
      const recipient = conversation.contact.externalId || conversation.contact.platformId;
      if (conversation.channel.type === 'WHATSAPP') {
        await this.whatsAppService.sendText(businessId, recipient, content);
      } else if (conversation.channel.type === 'INSTAGRAM') {
        const accessToken = (conversation.channel.credentials as any)?.accessToken;
        const result = await this.instagramApi.sendText(recipient, content, accessToken);
        if (!result) throw new Error('Instagram provider did not accept the message');
      }

      const savedMsg = await this.prisma.message.update({
        where: { id: pendingMessage.id },
        data: { status: 'SENT' },
      });
      this.realtimeGateway.emitNewMessage(businessId, conversationId, savedMsg);
      return savedMsg;
    } catch (error) {
      await this.prisma.message.update({
        where: { id: pendingMessage.id },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  }

  /**
   * Provision or verify an Evolution API WhatsApp instance
   */
  async provisionWhatsAppInstance(
    instanceName: string,
    apiBaseUrl: string
  ) {
    const webhookUrl = `${apiBaseUrl.replace(/\/+$/, '')}/api/webhooks/whatsapp/${encodeURIComponent(instanceName)}`;
    return this.evolutionApi.createInstance(instanceName, webhookUrl);
  }

  /**
   * Fetch QR code for WhatsApp pairing
   */
  async getWhatsAppQrCode(instanceName: string) {
    return this.evolutionApi.getQrCode(instanceName);
  }

  /**
   * Check connection status
   */
  async getWhatsAppStatus(instanceName: string) {
    return this.evolutionApi.checkStatus(instanceName);
  }
}
