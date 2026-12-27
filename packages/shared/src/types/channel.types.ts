import type { AuthMode, ChannelStatus, ChannelType } from '../constants/index.js';

export interface WhatsAppBaileysCredentials {
  instanceName: string;
  serverUrl?: string;
  apikey?: string;
  webhookUrl?: string;
  qrCode?: string;
}

export interface WhatsAppCloudCredentials {
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  webhookVerifyToken: string;
}

export interface InstagramOAuthCredentials {
  pageId: string;
  igUserId: string;
  username?: string;
  accessToken: string;
  tokenExpiresAt?: string | Date;
  permissions?: string[];
}

export type ChannelCredentials =
  | WhatsAppBaileysCredentials
  | WhatsAppCloudCredentials
  | InstagramOAuthCredentials
  | Record<string, unknown>;

export interface ChannelConfig {
  autoReply: boolean;
  aiEnabled: boolean;
  humanTakeoverMinutes: number;
  dailyMessageLimit?: number;
  welcomeMessage?: string;
  offHoursMessage?: string;
  customWebhookUrl?: string;
}

export interface Channel {
  id: string;
  businessId: string;
  type: ChannelType;
  authMode: AuthMode;
  status: ChannelStatus;
  identifier: string; // phone number (e.g. +1234567890) or IG User ID
  name: string;
  credentials?: ChannelCredentials;
  config: ChannelConfig;
  qrCode?: string;
  lastSyncAt?: string | Date;
  connectedAt?: string | Date;
  errorMessage?: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface CreateChannelInput {
  businessId: string;
  type: ChannelType;
  authMode: AuthMode;
  identifier: string;
  name: string;
  credentials?: ChannelCredentials;
  config?: Partial<ChannelConfig>;
}

export interface UpdateChannelInput {
  name?: string;
  status?: ChannelStatus;
  credentials?: ChannelCredentials;
  config?: Partial<ChannelConfig>;
  qrCode?: string;
  errorMessage?: string;
  lastSyncAt?: string | Date;
  connectedAt?: string | Date;
}
