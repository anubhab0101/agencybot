import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ConnectChannelDto } from './dto/connect-channel.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';
import { ChannelType, ChannelStatus } from '../../common/types';
import { ChannelAuthMode } from '@prisma/client';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);
  private readonly evolutionApiUrl: string;
  private readonly evolutionApiKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {
    this.evolutionApiUrl = this.configService
      .get<string>('EVOLUTION_API_URL', 'http://localhost:8080')
      .replace(/\/+$/, '');
    this.evolutionApiKey = this.configService.get<string>('EVOLUTION_API_KEY', '');
    if (
      this.configService.get<string>('NODE_ENV') === 'production' &&
      (this.evolutionApiKey.length < 32 || /replace|your[_-]|example|changeme|default/i.test(this.evolutionApiKey))
    ) {
      this.logger.warn(
        'EVOLUTION_API_KEY is missing or weak. Evolution API endpoints will stay disabled until configured (direct Baileys WhatsApp is unaffected).',
      );
    }
  }

  private logEvolutionRequestFailure(operation: string, error: unknown) {
    const axiosError = axios.isAxiosError(error) ? error : undefined;
    const status = axiosError?.response?.status;
    const allowedStatuses = new Set([400, 401, 403, 404, 408, 409, 422, 429, 500, 502, 503, 504]);
    const safeStatus = status !== undefined && allowedStatuses.has(status) ? status : 'other';
    const allowedCodes = new Set([
      'ECONNREFUSED',
      'ETIMEDOUT',
      'ECONNABORTED',
      'ECONNRESET',
      'ENOTFOUND',
      'EAI_AGAIN',
    ]);
    const code = axiosError?.code && allowedCodes.has(axiosError.code) ? axiosError.code : 'other';
    this.logger.warn(
      `Evolution API ${operation} failed (status=${safeStatus}, code=${code})`,
    );
  }

  async listChannels(businessId: string) {
    return this.prisma.channel.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        businessId: true,
        type: true,
        name: true,
        status: true,
        externalAccountId: true,
        instanceName: true,
        lastSyncAt: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            conversations: true,
          },
        },
      },
    });
  }

  private async findChannelRecord(businessId: string, channelId: string) {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, businessId },
      include: {
        _count: {
          select: {
            conversations: true,
          },
        },
      },
    });

    if (!channel) {
      throw new NotFoundException(`Channel '${channelId}' not found for business`);
    }

    return channel;
  }

  private toPublicChannel(channel: any) {
    const { credentials: _credentials, qrCode: _qrCode, ...safeChannel } = channel;
    return safeChannel;
  }

  async getChannel(businessId: string, channelId: string) {
    return this.toPublicChannel(await this.findChannelRecord(businessId, channelId));
  }

  async connectChannel(businessId: string, dto: ConnectChannelDto) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: {
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const subscription = business.subscriptions[0];
    if (
      subscription &&
      (['CANCELLED', 'PAST_DUE', 'EXPIRED', 'PAUSED'].includes(subscription.status) ||
        ((subscription.renewalDate || subscription.currentPeriodEnd) &&
          (subscription.renewalDate || subscription.currentPeriodEnd)! < new Date()))
    ) {
      throw new BadRequestException('An active subscription is required to connect messaging channels');
    }

    const maxChannels = subscription?.maxChannels || 2;
    const connectedChannels = await this.prisma.channel.count({
      where: {
        businessId,
        status: { in: [ChannelStatus.CONNECTED, ChannelStatus.QR_READY, 'PENDING'] },
      },
    });
    if (connectedChannels >= maxChannels) {
      throw new BadRequestException(
        `Subscription plan allows max ${maxChannels} connected channels. Please upgrade plan.`,
      );
    }

    if (dto.type === ChannelType.WHATSAPP) {
      return this.connectWhatsAppChannel(businessId, dto);
    } else if (dto.type === ChannelType.INSTAGRAM) {
      return this.connectInstagramChannel(businessId, dto);
    }

    throw new BadRequestException(`Unsupported channel type: ${dto.type}`);
  }

  private async connectWhatsAppChannel(businessId: string, dto: ConnectChannelDto) {
    if (
      !this.evolutionApiKey.trim() ||
      /replace|your[_-]|example|changeme|default|placeholder/i.test(this.evolutionApiKey)
    ) {
      throw new ServiceUnavailableException(
        'WhatsApp provider is not configured; set a valid EVOLUTION_API_KEY',
      );
    }

    // Never let a tenant choose a provider instance name: the Evolution API key is shared.
    const instanceName = `agency_${businessId.slice(0, 8)}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const instanceToken = randomBytes(32).toString('hex');
    const webhookSecret = this.configService.get<string>('EVOLUTION_WEBHOOK_SECRET', '');
    if (!webhookSecret) {
      throw new BadRequestException('EVOLUTION_WEBHOOK_SECRET must be configured before connecting WhatsApp');
    }
    const apiBaseUrl = this.configService.get<string>('API_BASE_URL', 'http://localhost:3001').replace(/\/+$/, '');

    let qrCode: string | null = null;
    const initialStatus = ChannelStatus.QR_READY;

    // Call Evolution API if configured
    try {
      const response = await axios.post(
        `${this.evolutionApiUrl}/instance/create`,
        {
          instanceName,
          token: instanceToken,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS',
          webhook: {
            url: `${apiBaseUrl}/api/webhooks/whatsapp/${instanceName}`,
            enabled: true,
            byEvents: false,
            base64: true,
            headers: { 'x-evolution-webhook-secret': webhookSecret },
            events: ['MESSAGES_UPSERT'],
          },
        },
        {
          headers: {
            apikey: this.evolutionApiKey,
            'Content-Type': 'application/json',
          },
          timeout: 4000,
        },
      );

      if (response.data?.qrcode?.base64) {
        qrCode = response.data.qrcode.base64;
      }
    } catch (error: unknown) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      const code = axios.isAxiosError(error) ? error.code : undefined;
      this.logEvolutionRequestFailure('instance creation', error);

      if (status === 401 || status === 403) {
        throw new ServiceUnavailableException(
          'WhatsApp provider rejected its credentials; check EVOLUTION_API_KEY',
        );
      }
      if (code === 'ECONNREFUSED') {
        throw new ServiceUnavailableException(
          'WhatsApp provider connection was refused; check EVOLUTION_API_URL and ensure Evolution is running',
        );
      }
      if (code === 'ETIMEDOUT' || code === 'ECONNABORTED') {
        throw new ServiceUnavailableException(
          'WhatsApp provider connection timed out; check EVOLUTION_API_URL and ensure Evolution is reachable',
        );
      }
      throw new ServiceUnavailableException(
        'WhatsApp provider request failed; check EVOLUTION_API_URL and EVOLUTION_API_KEY',
      );
    }

    const channel = await this.prisma.channel.create({
      data: {
        businessId,
        type: ChannelType.WHATSAPP,
        authMode: ChannelAuthMode.BAILEYS,
        name: dto.name,
        instanceName,
        status: initialStatus,
        qrCode,
        credentials: {
          instanceName,
          token: instanceToken,
          apiUrl: this.evolutionApiUrl,
        },
        lastSyncAt: new Date(),
      },
    });

    const safeChannel = this.toPublicChannel(channel);
    this.realtimeGateway.emitChannelStatusChange(businessId, safeChannel);
    return safeChannel;
  }

  private async connectInstagramChannel(businessId: string, dto: ConnectChannelDto) {
    if (!dto.credentials?.accessToken || !dto.credentials?.pageId) {
      throw new BadRequestException(
        'Instagram connection requires accessToken and pageId credentials',
      );
    }

    const channel = await this.prisma.channel.create({
      data: {
        businessId,
        type: ChannelType.INSTAGRAM,
        authMode: ChannelAuthMode.INSTAGRAM_OAUTH,
        name: dto.name,
        status: ChannelStatus.CONNECTED,
        externalAccountId: dto.credentials.pageId,
        credentials: {
          pageId: dto.credentials.pageId,
          accessToken: dto.credentials.accessToken,
        },
        lastSyncAt: new Date(),
      },
    });

    const safeChannel = this.toPublicChannel(channel);
    this.realtimeGateway.emitChannelStatusChange(businessId, safeChannel);
    return safeChannel;
  }

  async getChannelStatus(businessId: string, channelId: string) {
    const channel = await this.findChannelRecord(businessId, channelId);

    if (channel.type === ChannelType.WHATSAPP) {
      const credentials = channel.credentials as Record<string, any> | null;
      const instanceName = credentials?.instanceName || channel.instanceName;

      if (instanceName) {
        try {
          const resp = await axios.get(
            `${this.evolutionApiUrl}/instance/connectionState/${instanceName}`,
            {
              headers: { apikey: this.evolutionApiKey },
              timeout: 3000,
            },
          );

          const state = resp.data?.instance?.state;
          const status =
            state === 'open'
              ? ChannelStatus.CONNECTED
              : state === 'connecting'
              ? ChannelStatus.QR_READY
              : ChannelStatus.DISCONNECTED;

          if (status !== channel.status) {
            const updated = await this.prisma.channel.update({
              where: { id: channelId },
              data: { status, lastSyncAt: new Date() },
            });
            const safeChannel = this.toPublicChannel(updated);
            this.realtimeGateway.emitChannelStatusChange(businessId, safeChannel);
            return safeChannel;
          }
        } catch (error: unknown) {
          this.logEvolutionRequestFailure('WhatsApp status lookup', error);
        }
      }
    }

    return this.toPublicChannel(channel);
  }

  async getQrCode(businessId: string, channelId: string) {
    const channel = await this.findChannelRecord(businessId, channelId);

    if (channel.type !== ChannelType.WHATSAPP) {
      throw new BadRequestException('QR code is only available for WhatsApp channels');
    }

    const credentials = channel.credentials as Record<string, any> | null;
    const instanceName = credentials?.instanceName || channel.instanceName;

    if (instanceName) {
      try {
        const resp = await axios.get(
          `${this.evolutionApiUrl}/instance/connect/${instanceName}`,
          {
            headers: { apikey: this.evolutionApiKey },
            timeout: 3000,
          },
        );

        if (resp.data?.base64) {
          const updated = await this.prisma.channel.update({
            where: { id: channelId },
            data: {
              qrCode: resp.data.base64,
              status: ChannelStatus.QR_READY,
              lastSyncAt: new Date(),
            },
          });
          return { qrCode: resp.data.base64, status: ChannelStatus.QR_READY };
        }
      } catch (error: unknown) {
        this.logEvolutionRequestFailure('WhatsApp QR refresh', error);
      }
    }

    if (!channel.qrCode) {
      throw new ServiceUnavailableException('WhatsApp provider has not supplied a pairing QR code yet');
    }
    return { qrCode: channel.qrCode, status: channel.status };
  }

  async disconnectChannel(businessId: string, channelId: string) {
    const channel = await this.findChannelRecord(businessId, channelId);

    if (channel.type === ChannelType.WHATSAPP) {
      const credentials = channel.credentials as Record<string, any> | null;
      const instanceName = credentials?.instanceName || channel.instanceName;

      if (instanceName) {
        try {
          await axios.delete(`${this.evolutionApiUrl}/instance/logout/${instanceName}`, {
            headers: { apikey: this.evolutionApiKey },
            timeout: 3000,
          });
        } catch (error: unknown) {
          this.logEvolutionRequestFailure('WhatsApp logout', error);
        }
      }
    }

    const updated = await this.prisma.channel.update({
      where: { id: channelId },
      data: {
        status: ChannelStatus.DISCONNECTED,
        qrCode: null,
      },
    });

    const safeChannel = this.toPublicChannel(updated);
    this.realtimeGateway.emitChannelStatusChange(businessId, safeChannel);
    return safeChannel;
  }

  async removeChannel(businessId: string, channelId: string) {
    await this.disconnectChannel(businessId, channelId);
    const deleted = await this.prisma.channel.delete({
      where: { id: channelId },
    });
    return { id: deleted.id, businessId: deleted.businessId, deleted: true };
  }
}
