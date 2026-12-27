import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { SubscriptionPlan, SubscriptionStatus, ConversationStatus } from '../../common/types';

@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);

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
            currentPeriodEnd: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            renewalDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            maxChannels: 2,
            maxConversationsPerMonth: 500,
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

    return this.prisma.business.findMany({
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

    return business;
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

    return {
      businessId: id,
      totalConversations,
      openConversations,
      humanTakeoverConversations,
      totalContacts,
      activeChannels,
      messagesToday,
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
