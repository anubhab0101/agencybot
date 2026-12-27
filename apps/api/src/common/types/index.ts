import { Request } from 'express';

export enum UserRole {
  SUPERADMIN = 'SUPERADMIN',
  AGENCY_ADMIN = 'AGENCY_ADMIN',
  BUSINESS_OWNER = 'BUSINESS_OWNER',
  AGENT = 'AGENT',
}

export enum ChannelType {
  WHATSAPP = 'WHATSAPP',
  INSTAGRAM = 'INSTAGRAM',
}

export enum ChannelStatus {
  CONNECTED = 'CONNECTED',
  DISCONNECTED = 'DISCONNECTED',
  QR_READY = 'QR_READY',
  ERROR = 'ERROR',
}

export enum ConversationStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  TAKEN_OVER = 'TAKEN_OVER',
  SNOOZED = 'SNOOZED',
}

export enum MessageSenderType {
  USER = 'USER',
  CONTACT = 'CONTACT',
  BOT = 'BOT',
  SYSTEM = 'SYSTEM',
}

export enum MessageDirection {
  INBOUND = 'INBOUND',
  OUTBOUND = 'OUTBOUND',
}

export enum MessageStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
}

export enum SubscriptionPlan {
  FREE = 'FREE',
  STARTER = 'STARTER',
  PRO = 'PRO',
  ENTERPRISE = 'ENTERPRISE',
}

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  PAST_DUE = 'PAST_DUE',
  CANCELLED = 'CANCELLED',
  TRIAL = 'TRIAL',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum PaymentMethod {
  MANUAL_TRANSFER = 'MANUAL_TRANSFER',
  CASH = 'CASH',
  STRIPE = 'STRIPE',
  RAZORPAY = 'RAZORPAY',
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  businessId?: string | null;
}

export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
  businessId?: string;
  tenantId?: string;
}
