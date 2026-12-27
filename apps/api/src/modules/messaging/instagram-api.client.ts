import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';

@Injectable()
export class InstagramApiClient {
  private readonly logger = new Logger(InstagramApiClient.name);
  private readonly client: AxiosInstance;
  private readonly apiVersion: string;

  constructor() {
    this.apiVersion = process.env.INSTAGRAM_GRAPH_API_VERSION || 'v20.0';
    this.client = axios.create({
      baseURL: `https://graph.facebook.com/${this.apiVersion}`,
      timeout: 30000,
    });
  }

  /**
   * Helper to execute Meta Graph API calls with exponential backoff on transient errors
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
        const metaError = err?.response?.data?.error;
        const status = err?.response?.status;
        const code = metaError?.code;

        // Meta error code 190 = Invalid OAuth Access Token / Token expired
        if (code === 190) {
          this.logger.error(
            `[InstagramApiClient] Meta Access Token has expired or is invalid (Code 190). Please re-authenticate your Instagram account in Settings.`
          );
          throw err;
        }

        const isTransient = status >= 500 || err?.code === 'ECONNRESET' || err?.code === 'ETIMEDOUT';

        if (!isTransient || attempt >= maxRetries) {
          throw err;
        }

        this.logger.warn(
          `[InstagramApiClient] Transient failure during ${operationName} (attempt ${attempt}/${maxRetries}). Retrying in ${delay}ms...`
        );
        await new Promise((res) => setTimeout(res, delay));
        delay *= 2;
      }
    }

    throw new Error(`[InstagramApiClient] Retries exhausted for ${operationName}`);
  }

  /**
   * Send text reply via Meta Instagram Graph API
   */
  async sendText(
    recipientId: string,
    text: string,
    accessToken?: string
  ): Promise<any> {
    const token = accessToken || process.env.INSTAGRAM_PAGE_ACCESS_TOKEN;
    if (!token) {
      this.logger.warn('No Instagram access token available. Skipping IG outbound message.');
      return null;
    }

    return this.executeWithRetry('sendText', async () => {
      this.logger.log('Sending Instagram DM.');
      const response = await this.client.post(
        '/me/messages',
        {
          recipient: { id: recipientId },
          message: { text },
        },
        {
          params: { access_token: token },
        }
      );
      return response.data;
    });
  }

  /**
   * Send image/media reply via Meta Instagram Graph API
   */
  async sendMedia(
    recipientId: string,
    mediaUrl: string,
    type: 'image' | 'video' = 'image',
    accessToken?: string
  ): Promise<any> {
    const token = accessToken || process.env.INSTAGRAM_PAGE_ACCESS_TOKEN;
    if (!token) return null;

    return this.executeWithRetry(`sendMedia (${type})`, async () => {
      const response = await this.client.post(
        '/me/messages',
        {
          recipient: { id: recipientId },
          message: {
            attachment: {
              type,
              payload: {
                url: mediaUrl,
                is_reusable: true,
              },
            },
          },
        },
        {
          params: { access_token: token },
        }
      );
      return response.data;
    });
  }
}
