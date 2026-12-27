import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';

export interface EvolutionCreateInstanceOptions {
  instanceName: string;
  token?: string;
  qrcode?: boolean;
  webhookUrl?: string;
  events?: string[];
}

export interface EvolutionQrCodeResponse {
  pairingCode?: string;
  code?: string;
  base64?: string;
  count?: number;
}

export interface EvolutionInstanceStatus {
  instance: {
    instanceName: string;
    state: 'open' | 'close' | 'connecting' | string;
  };
}

@Injectable()
export class EvolutionApiClient {
  private readonly logger = new Logger(EvolutionApiClient.name);
  private readonly client: AxiosInstance;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor() {
    this.baseUrl =
      process.env.EVOLUTION_API_URL?.replace(/\/+$/, '') ||
      'http://localhost:8080';
    this.apiKey = process.env.EVOLUTION_API_KEY || '';

    this.client = axios.create({
      baseURL: this.baseUrl,
      headers: {
        'apikey': this.apiKey,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    });
  }

  private assertConfigured() {
    if (!this.apiKey) throw new Error('EVOLUTION_API_KEY is not configured');
  }

  private normalizeRecipient(to: string): string {
    const recipient = String(to || '').trim();
    if (recipient.includes('@')) {
      if (!/^[\w.+:-]{1,128}@(s\.whatsapp\.net|g\.us|lid)$/i.test(recipient)) {
        throw new Error('WhatsApp recipient JID is invalid');
      }
      return recipient;
    }

    const digits = recipient.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      throw new Error('WhatsApp recipient phone number is invalid');
    }
    return `${digits}@s.whatsapp.net`;
  }

  /**
   * 1. Create a new WhatsApp instance in the user's running Evolution API deployment
   */
  async createInstance(
    instanceName: string,
    webhookUrl?: string,
    options: Partial<EvolutionCreateInstanceOptions> = {}
  ): Promise<any> {
    this.assertConfigured();
    try {
      this.logger.log('Creating Evolution API instance.');
      const payload: Record<string, any> = {
        instanceName,
        token: options.token || instanceName,
        qrcode: options.qrcode ?? true,
        integration: 'BAILEYS',
        rejectCall: false,
        msgCall: 'Audio/Video calls are not supported on this automated line.',
        groupsIgnore: true,
        alwaysOnline: true,
        readMessages: true,
        readStatus: false,
        syncFullHistory: false,
      };

      if (webhookUrl) {
        payload.webhook = {
          url: webhookUrl,
          enabled: true,
          byEvents: false,
          base64: true,
          events: options.events || [
            'MESSAGES_UPSERT',
            'MESSAGES_UPDATE',
            'SEND_MESSAGE',
            'CONNECTION_UPDATE',
            'QRCODE_UPDATED',
          ],
        };
      }

      const response = await this.client.post('/instance/create', payload);
      return response.data;
    } catch (error: any) {
      this.logger.error(
        'Failed to create Evolution API instance.'
      );
      throw error;
    }
  }

  /**
   * 2. Get QR code for pairing WhatsApp device
   */
  async getQrCode(instanceName: string): Promise<EvolutionQrCodeResponse> {
    this.assertConfigured();
    try {
      this.logger.log('Fetching WhatsApp pairing QR code.');
      const response = await this.client.get(`/instance/connect/${encodeURIComponent(instanceName)}`);
      return response.data;
    } catch (error: any) {
      this.logger.error(
        'Failed to retrieve WhatsApp pairing QR code.'
      );
      throw error;
    }
  }

  /**
   * 3. Check connection status of an instance (open, close, connecting)
   */
  async checkStatus(instanceName: string): Promise<EvolutionInstanceStatus> {
    this.assertConfigured();
    try {
      const response = await this.client.get(
        `/instance/connectionState/${encodeURIComponent(instanceName)}`
      );
      return response.data;
    } catch (error: any) {
      this.logger.error(
        'Failed to check WhatsApp instance status.'
      );
      throw error;
    }
  }

  /**
   * Helper for retrying transient outbound provider errors with backoff
   */
  private async executeWithRetry<T>(
    operationName: string,
    operation: () => Promise<T>,
    maxRetries = 2
  ): Promise<T> {
    let attempt = 0;
    let delay = 1500;

    while (attempt < maxRetries) {
      try {
        return await operation();
      } catch (err: any) {
        attempt++;
        const status = err?.response?.status;
        const isTransient = status >= 500 || err?.code === 'ECONNRESET' || err?.code === 'ETIMEDOUT';

        if (!isTransient || attempt >= maxRetries) {
          throw err;
        }

        this.logger.warn(
          `[EvolutionApiClient] Transient failure during ${operationName} (attempt ${attempt}/${maxRetries}, HTTP ${status || 'NET'}). Retrying in ${delay}ms...`
        );
        await new Promise((res) => setTimeout(res, delay));
        delay *= 2;
      }
    }

    throw new Error(`[EvolutionApiClient] Retries exhausted for ${operationName}`);
  }

  /**
   * 4. Send outbound text message via Evolution API (/message/sendText/:instance)
   */
  async sendText(
    instanceName: string,
    to: string,
    text: string
  ): Promise<any> {
    this.assertConfigured();
    return this.executeWithRetry('sendText', async () => {
      const remoteJid = this.normalizeRecipient(to);

      this.logger.log('Sending WhatsApp text message.');

      const response = await this.client.post(
        `/message/sendText/${encodeURIComponent(instanceName)}`,
        {
          number: remoteJid,
          options: {
            delay: 1200,
            presence: 'composing',
            linkPreview: true,
          },
          text,
        }
      );

      return response.data;
    });
  }

  /**
   * 5. Send outbound media message via Evolution API (/message/sendMedia/:instance)
   */
  async sendMedia(
    instanceName: string,
    to: string,
    url: string,
    caption?: string,
    type: 'image' | 'video' | 'audio' | 'document' = 'image',
    fileName?: string
  ): Promise<any> {
    this.assertConfigured();
    return this.executeWithRetry('sendMedia', async () => {
      const remoteJid = this.normalizeRecipient(to);

      this.logger.log(`Sending WhatsApp ${type} message.`);

      const mimeTypeMap: Record<string, string> = {
        image: 'image/jpeg',
        video: 'video/mp4',
        audio: 'audio/mp4',
        document: 'application/pdf',
      };

      const payload: Record<string, any> = {
        number: remoteJid,
        options: {
          delay: 1500,
          presence: 'composing',
        },
        mediaMessage: {
          mediatype: type,
          caption: caption || '',
          media: url,
          fileName: fileName || `file_${Date.now()}`,
          mimetype: mimeTypeMap[type] || 'application/octet-stream',
        },
      };

      const response = await this.client.post(
        `/message/sendMedia/${encodeURIComponent(instanceName)}`,
        payload
      );

      return response.data;
    });
  }

  /**
   * Disconnect and logout instance
   */
  async logoutInstance(instanceName: string): Promise<any> {
    this.assertConfigured();
    try {
      const response = await this.client.delete(`/instance/logout/${encodeURIComponent(instanceName)}`);
      return response.data;
    } catch (error: any) {
      this.logger.warn('Could not log out the WhatsApp instance.');
      return null;
    }
  }
}
