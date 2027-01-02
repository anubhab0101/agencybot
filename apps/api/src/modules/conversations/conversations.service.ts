import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsAppService } from '../channels/whatsapp.service';
import { InstagramApiClient } from '../messaging/instagram-api.client';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ConversationQueryDto } from './dto/conversation-query.dto';
import { SendManualReplyDto } from './dto/send-manual-reply.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';
import {
  AuthenticatedUser,
  ConversationStatus,
  MessageSenderType,
  MessageDirection,
  MessageStatus,
  ChannelType,
} from '../../common/types';

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly whatsAppService: WhatsAppService,
    private readonly instagramApi: InstagramApiClient,
  ) {}

  async listConversations(businessId: string, query: ConversationQueryDto) {
    const page = Math.max(1, parseInt(query.page || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(query.limit || '20', 10)));
    const skip = (page - 1) * limit;

    const where: any = { businessId };

    if (query.status) {
      where.status = query.status;
    }

    if (query.channelId) {
      where.channelId = query.channelId;
    }

    if (query.humanTakeover !== undefined) {
      where.humanTakeover = query.humanTakeover === 'true';
    }

    if (query.search) {
      where.OR = [
        { contact: { name: { contains: query.search } } },
        { contact: { phone: { contains: query.search } } },
        { contact: { externalId: { contains: query.search } } },
        { messages: { some: { content: { contains: query.search } } } },
      ];
    }

    const [total, conversations] = await Promise.all([
      this.prisma.conversation.count({ where }),
      this.prisma.conversation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { lastMessageAt: 'desc' },
        include: {
          channel: {
            select: {
              id: true,
              name: true,
              type: true,
              status: true,
            },
          },
          contact: {
            select: {
              id: true,
              name: true,
              phone: true,
              externalId: true,
              avatarUrl: true,
            },
          },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
    ]);

    return {
      data: conversations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getConversationById(businessId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, businessId },
      include: {
        channel: {
          select: {
            id: true,
            businessId: true,
            type: true,
            name: true,
            status: true,
            externalAccountId: true,
            lastSyncAt: true,
          },
        },
        contact: true,
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 50,
          include: {
            senderUser: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException(`Conversation '${conversationId}' not found`);
    }

    // Reset unread count on retrieval
    if (conversation.unreadCount > 0) {
      await this.prisma.conversation.update({
        where: { id: conversationId },
        data: { unreadCount: 0 },
      });
      conversation.unreadCount = 0;
    }

    return conversation;
  }

  async getMessages(
    businessId: string,
    conversationId: string,
    query: { page?: string; limit?: string },
  ) {
    await this.getConversationById(businessId, conversationId);

    const page = Math.max(1, parseInt(query.page || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(query.limit || '50', 10)));
    const skip = (page - 1) * limit;

    const [total, messages] = await Promise.all([
      this.prisma.message.count({ where: { conversationId } }),
      this.prisma.message.findMany({
        where: { conversationId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          senderUser: {
            select: {
              id: true,
              name: true,
              role: true,
            },
          },
        },
      }),
    ]);

    return {
      data: messages.reverse(),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async sendManualReply(
    businessId: string,
    conversationId: string,
    user: AuthenticatedUser,
    dto: SendManualReplyDto,
  ) {
    const conversation = await this.getConversationById(businessId, conversationId);
    const pendingMessage = await this.prisma.message.create({
      data: {
        businessId,
        conversationId,
        senderType: MessageSenderType.USER,
        senderId: user.id,
        direction: MessageDirection.OUTBOUND,
        status: MessageStatus.PENDING,
        content: dto.content,
        mediaUrl: dto.mediaUrl,
        mediaType: dto.mediaType,
      },
    });

    const updatedConversation = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        lastMessageAt: new Date(),
        status:
          conversation.status === ConversationStatus.CLOSED
            ? ConversationStatus.OPEN
            : conversation.status,
      },
    });

    let status = MessageStatus.FAILED;
    try {
      await this.dispatchOutboundMessage(
        conversation.channelId,
        businessId,
        conversation.contact,
        dto.content,
      );
      status = MessageStatus.SENT;
    } catch (error) {
      this.logger.warn(`Manual message delivery failed for conversation ${conversationId}`);
    }

    const message = await this.prisma.message.update({
      where: { id: pendingMessage.id },
      data: { status },
      include: {
        senderUser: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    this.realtimeGateway.emitNewMessage(businessId, conversationId, message);
    this.realtimeGateway.emitConversationUpdated(businessId, updatedConversation);
    return message;
  }

  private async dispatchOutboundMessage(
    channelId: string,
    businessId: string,
    contact: any,
    text: string,
  ) {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, businessId },
    });
    if (!channel || channel.status !== 'CONNECTED') {
      throw new BadRequestException('Channel is not connected');
    }

    if (channel.type === ChannelType.WHATSAPP) {
      const recipient = contact.phone || contact.externalId || contact.platformId;
      if (!recipient) {
        throw new BadRequestException('WhatsApp contact is missing delivery details');
      }
      await this.whatsAppService.sendText(businessId, recipient, text);
      return;
    }

    if (channel.type === ChannelType.INSTAGRAM) {
      const credentials = channel.credentials as Record<string, any> | null;
      const recipient = contact.externalId || contact.platformId;
      if (!recipient || !credentials?.accessToken) {
        throw new BadRequestException('Instagram channel or contact is missing delivery details');
      }
      const result = await this.instagramApi.sendText(recipient, text, credentials.accessToken);
      if (!result) throw new BadRequestException('Instagram provider did not accept the message');
    }
  }

  async takeoverConversation(
    businessId: string,
    conversationId: string,
    user: AuthenticatedUser,
  ) {
    await this.getConversationById(businessId, conversationId);

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        humanTakeover: true,
        status: ConversationStatus.TAKEN_OVER,
      },
      include: {
        channel: {
          select: {
            id: true,
            businessId: true,
            type: true,
            name: true,
            status: true,
            externalAccountId: true,
            lastSyncAt: true,
          },
        },
        contact: true,
      },
    });

    // Create system notification message
    const sysMsg = await this.prisma.message.create({
      data: {
        conversationId,
        businessId,
        senderType: MessageSenderType.SYSTEM,
        direction: MessageDirection.OUTBOUND,
        status: MessageStatus.DELIVERED,
        content: `Human agent ${user.name} has taken over this conversation. AI responses paused.`,
      },
    });

    this.realtimeGateway.emitHumanTakeoverAlert(businessId, {
      conversationId,
      agentId: user.id,
      agentName: user.name,
      takenAt: new Date().toISOString(),
      action: 'takeover',
    });
    this.realtimeGateway.emitNewMessage(businessId, conversationId, sysMsg);
    this.realtimeGateway.emitConversationUpdated(businessId, updated);

    return updated;
  }

  async releaseConversation(
    businessId: string,
    conversationId: string,
    user: AuthenticatedUser,
  ) {
    await this.getConversationById(businessId, conversationId);

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        humanTakeover: false,
        status: ConversationStatus.OPEN,
      },
      include: {
        channel: {
          select: {
            id: true,
            businessId: true,
            type: true,
            name: true,
            status: true,
            externalAccountId: true,
            lastSyncAt: true,
          },
        },
        contact: true,
      },
    });

    // Create system notification message
    const sysMsg = await this.prisma.message.create({
      data: {
        conversationId,
        businessId,
        senderType: MessageSenderType.SYSTEM,
        direction: MessageDirection.OUTBOUND,
        status: MessageStatus.DELIVERED,
        content: `Human agent ${user.name} released this conversation. AI responses resumed.`,
      },
    });

    this.realtimeGateway.emitHumanTakeoverAlert(businessId, {
      conversationId,
      agentId: user.id,
      agentName: user.name,
      releasedAt: new Date().toISOString(),
      action: 'release',
    });
    this.realtimeGateway.emitNewMessage(businessId, conversationId, sysMsg);
    this.realtimeGateway.emitConversationUpdated(businessId, updated);

    return updated;
  }

  async closeConversation(businessId: string, conversationId: string) {
    await this.getConversationById(businessId, conversationId);

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        status: ConversationStatus.CLOSED,
        humanTakeover: false,
      },
      include: {
        channel: {
          select: {
            id: true,
            businessId: true,
            type: true,
            name: true,
            status: true,
            externalAccountId: true,
            lastSyncAt: true,
          },
        },
        contact: true,
      },
    });

    this.realtimeGateway.emitConversationUpdated(businessId, updated);
    return updated;
  }

  async updateConversation(
    businessId: string,
    conversationId: string,
    dto: UpdateConversationDto,
  ) {
    await this.getConversationById(businessId, conversationId);

    return this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        status: dto.status,
        metadata: dto.metadata,
      },
    });
  }

  /**
   * Captures a PII-scrubbed snippet of a winning sale conversation into
   * business.settings.wonChats (capped at latest 20 per tenant) so the AI
   * learns real persuasion and closing patterns from successful deals.
   */
  async markConversationWon(
    businessId: string,
    conversationId: string,
    trigger: 'MANUAL_WON' | 'ORDER' | 'APPOINTMENT' = 'MANUAL_WON',
  ) {
    await this.getConversationById(businessId, conversationId);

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

    if (!snippet) {
      throw new BadRequestException('No text messages available to save as a winning reference chat.');
    }

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { settings: true },
    });
    const settings = (business?.settings as Record<string, any>) || {};
    const existingWon = Array.isArray(settings.wonChats) ? settings.wonChats : [];

    const filtered = existingWon.filter(
      (item: any) => item?.conversationId !== conversationId,
    );
    const entry = {
      id: `won-${Date.now()}`,
      conversationId,
      trigger,
      snippet,
      capturedAt: new Date().toISOString(),
    };
    const nextWonChats = [entry, ...filtered].slice(0, 20);

    await this.prisma.business.update({
      where: { id: businessId },
      data: {
        settings: {
          ...settings,
          wonChats: nextWonChats,
        } as any,
      },
    });

    return { success: true, entry, totalWonChats: nextWonChats.length };
  }
}
