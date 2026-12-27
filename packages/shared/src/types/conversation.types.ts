import type { ChannelType, ConversationStatus } from '../constants/index.js';

export interface Contact {
  id: string;
  businessId: string;
  externalId: string; // Phone number in E.164 format or Instagram Scoped ID
  name?: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  channelType: ChannelType;
  tags?: string[];
  customFields?: Record<string, unknown>;
  notes?: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface Conversation {
  id: string;
  businessId: string;
  channelId: string;
  channelType: ChannelType;
  contactId: string;
  contact?: Contact;
  status: ConversationStatus;
  assignedAgentId?: string;
  assignedHumanUserId?: string;
  lastMessageId?: string;
  lastMessagePreview?: string;
  lastMessageAt?: string | Date;
  unreadCount: number;
  contextData?: Record<string, unknown>;
  takeoverUntil?: string | Date;
  takeoverReason?: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface ConversationFilter {
  businessId: string;
  channelId?: string;
  channelType?: ChannelType;
  status?: ConversationStatus;
  assignedHumanUserId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface UpdateConversationInput {
  status?: ConversationStatus;
  assignedHumanUserId?: string | null;
  takeoverUntil?: string | Date | null;
  takeoverReason?: string | null;
  unreadCount?: number;
  contextData?: Record<string, unknown>;
}
