import type {
  ChannelType,
  ContentType,
  Direction,
  MessageStatus,
  SenderType,
} from '../constants/index.js';

export interface LocationPayload {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}

export interface MediaAttachment {
  url: string;
  mimeType: string;
  fileName?: string;
  fileSize?: number;
  caption?: string;
  duration?: number; // duration in seconds for audio/video
}

export interface InteractiveButton {
  id: string;
  title: string;
  type?: 'reply' | 'url' | 'call';
  value?: string;
}

export interface InteractiveListRow {
  id: string;
  title: string;
  description?: string;
}

export interface InteractiveListSection {
  title: string;
  rows: InteractiveListRow[];
}

export interface InteractivePayload {
  type: 'button' | 'list' | 'quick_reply';
  header?: string;
  body: string;
  footer?: string;
  buttons?: InteractiveButton[];
  sections?: InteractiveListSection[];
}

export interface NormalizedMessage {
  id: string;
  externalId?: string;
  conversationId: string;
  businessId: string;
  channelId: string;
  channelType: ChannelType;
  direction: Direction;
  senderType: SenderType;
  contentType: ContentType;
  text?: string;
  media?: MediaAttachment;
  location?: LocationPayload;
  interactive?: InteractivePayload;
  status: MessageStatus;
  rawPayload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  replyToMessageId?: string;
  timestamp: string | Date;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface SendMessagePayload {
  recipientId: string; // phone number or IG Scoped ID
  channelId: string;
  channelType: ChannelType;
  conversationId?: string;
  contentType: ContentType;
  text?: string;
  mediaUrl?: string;
  mediaMimeType?: string;
  mediaFileName?: string;
  caption?: string;
  location?: LocationPayload;
  interactive?: InteractivePayload;
  templateName?: string;
  templateParams?: Record<string, string>;
  replyToMessageId?: string;
  metadata?: Record<string, unknown>;
}

export interface MessageDeliveryReport {
  messageId: string;
  externalId?: string;
  channelId: string;
  recipientId: string;
  status: MessageStatus;
  timestamp: string | Date;
  errorReason?: string;
}
