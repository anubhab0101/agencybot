/**
 * AgencyBot Constants and Enumerations
 */

// Channel Types
export const ChannelType = {
  WHATSAPP: 'WHATSAPP',
  INSTAGRAM: 'INSTAGRAM',
} as const;
export type ChannelType = (typeof ChannelType)[keyof typeof ChannelType];

// WhatsApp & Instagram Authentication Modes
export const AuthMode = {
  BAILEYS: 'BAILEYS',
  CLOUD_API: 'CLOUD_API',
  INSTAGRAM_OAUTH: 'INSTAGRAM_OAUTH',
} as const;
export type AuthMode = (typeof AuthMode)[keyof typeof AuthMode];

// Channel Connection Status
export const ChannelStatus = {
  CONNECTED: 'CONNECTED',
  DISCONNECTED: 'DISCONNECTED',
  CONNECTING: 'CONNECTING',
  ERROR: 'ERROR',
  QR_READY: 'QR_READY',
  SUSPENDED: 'SUSPENDED',
} as const;
export type ChannelStatus = (typeof ChannelStatus)[keyof typeof ChannelStatus];

// Message Direction
export const Direction = {
  INBOUND: 'INBOUND',
  OUTBOUND: 'OUTBOUND',
} as const;
export type Direction = (typeof Direction)[keyof typeof Direction];

// Message Sender Type
export const SenderType = {
  USER: 'USER',
  AGENT: 'AGENT',
  HUMAN_AGENT: 'HUMAN_AGENT',
  SYSTEM: 'SYSTEM',
} as const;
export type SenderType = (typeof SenderType)[keyof typeof SenderType];

// Message Content Type
export const ContentType = {
  TEXT: 'TEXT',
  IMAGE: 'IMAGE',
  AUDIO: 'AUDIO',
  VIDEO: 'VIDEO',
  DOCUMENT: 'DOCUMENT',
  LOCATION: 'LOCATION',
  TEMPLATE: 'TEMPLATE',
  INTERACTIVE: 'INTERACTIVE',
  SYSTEM: 'SYSTEM',
} as const;
export type ContentType = (typeof ContentType)[keyof typeof ContentType];

// Message Status
export const MessageStatus = {
  PENDING: 'PENDING',
  SENT: 'SENT',
  DELIVERED: 'DELIVERED',
  READ: 'READ',
  FAILED: 'FAILED',
} as const;
export type MessageStatus = (typeof MessageStatus)[keyof typeof MessageStatus];

// Conversation Status
export const ConversationStatus = {
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
  HUMAN_TAKEOVER: 'HUMAN_TAKEOVER',
  ARCHIVED: 'ARCHIVED',
} as const;
export type ConversationStatus = (typeof ConversationStatus)[keyof typeof ConversationStatus];

// Knowledge Types & Categories
export const KnowledgeType = {
  FAQ: 'FAQ',
  PRODUCT: 'PRODUCT',
  SERVICE: 'SERVICE',
  POLICY: 'POLICY',
  PRICING: 'PRICING',
  GENERAL: 'GENERAL',
} as const;
export type KnowledgeType = (typeof KnowledgeType)[keyof typeof KnowledgeType];

// Business Policy Types
export const PolicyType = {
  RETURN: 'RETURN',
  PRIVACY: 'PRIVACY',
  TERMS: 'TERMS',
  CANCELLATION: 'CANCELLATION',
  SHIPPING: 'SHIPPING',
  WARRANTY: 'WARRANTY',
  CUSTOM: 'CUSTOM',
} as const;
export type PolicyType = (typeof PolicyType)[keyof typeof PolicyType];

// AI LLM Providers
export const LLMProvider = {
  NVIDIA: 'NVIDIA',
  OPENAI: 'OPENAI',
  ANTHROPIC: 'ANTHROPIC',
  GROQ: 'GROQ',
  OLLAMA: 'OLLAMA',
} as const;
export type LLMProvider = (typeof LLMProvider)[keyof typeof LLMProvider];

// Subscription Plans
export const PlanType = {
  FREE: 'FREE',
  STARTER: 'STARTER',
  PRO: 'PRO',
  ENTERPRISE: 'ENTERPRISE',
} as const;
export type PlanType = (typeof PlanType)[keyof typeof PlanType];

// Subscription Status
export const SubscriptionStatus = {
  TRIALING: 'TRIALING',
  ACTIVE: 'ACTIVE',
  PAST_DUE: 'PAST_DUE',
  CANCELED: 'CANCELED',
  INCOMPLETE: 'INCOMPLETE',
  EXPIRED: 'EXPIRED',
} as const;
export type SubscriptionStatus = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];

// Payment Method
export const PaymentMethod = {
  STRIPE: 'STRIPE',
  PAYPAL: 'PAYPAL',
  PIX: 'PIX',
  CREDIT_CARD: 'CREDIT_CARD',
  MANUAL: 'MANUAL',
  CRYPTO: 'CRYPTO',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

// Payment Status
export const PaymentStatus = {
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
  DISPUTED: 'DISPUTED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

// Business Status
export const BusinessStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  TRIAL: 'TRIAL',
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
} as const;
export type BusinessStatus = (typeof BusinessStatus)[keyof typeof BusinessStatus];

// Appointment Status
export const AppointmentStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type AppointmentStatus = (typeof AppointmentStatus)[keyof typeof AppointmentStatus];

// Order Status & Fulfillment
export const OrderStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SHIPPED: 'SHIPPED',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const OrderPaymentStatus = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  REFUNDED: 'REFUNDED',
} as const;
export type OrderPaymentStatus = (typeof OrderPaymentStatus)[keyof typeof OrderPaymentStatus];

// CRM Lead Stages
export const LeadStage = {
  NEW: 'NEW',
  CONTACTED: 'CONTACTED',
  QUALIFIED: 'QUALIFIED',
  PROPOSAL: 'PROPOSAL',
  WON: 'WON',
  LOST: 'LOST',
} as const;
export type LeadStage = (typeof LeadStage)[keyof typeof LeadStage];

// Quote Status
export const QuoteStatus = {
  DRAFT: 'DRAFT',
  SENT: 'SENT',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
} as const;
export type QuoteStatus = (typeof QuoteStatus)[keyof typeof QuoteStatus];

// Days of Week
export const DayOfWeek = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
} as const;
export type DayOfWeek = (typeof DayOfWeek)[keyof typeof DayOfWeek];

// Error Codes
export const ErrorCode = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  CHANNEL_DISCONNECTED: 'CHANNEL_DISCONNECTED',
  EVOLUTION_API_ERROR: 'EVOLUTION_API_ERROR',
  INSTAGRAM_API_ERROR: 'INSTAGRAM_API_ERROR',
  NVIDIA_API_ERROR: 'NVIDIA_API_ERROR',
  DATABASE_ERROR: 'DATABASE_ERROR',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

// AI Model Defaults
export const AI_DEFAULTS = {
  DEFAULT_MODEL: 'nvidia/nemotron-3.5-super',
  FAST_MODEL: 'nvidia/nemotron-3.5-super',
  REASONING_MODEL: 'nvidia/nemotron-3.5-super',
  EMBEDDING_MODEL: 'nvidia/nv-embedqa-e5-v5',
  MAX_TOKENS: 2048,
  TEMPERATURE: 0.3,
  TOP_P: 0.95,
  MAX_CONTEXT_CHUNKS: 5,
  MIN_RELEVANCE_SCORE: 0.72,
} as const;

// Plan Quota Limits
export const PLAN_LIMITS = {
  [PlanType.FREE]: {
    maxChannels: 1,
    maxMessagesPerMonth: 500,
    maxKnowledgeEntries: 20,
    hasHumanHandoff: false,
    hasCustomPrompts: false,
    hasAnalytics: false,
  },
  [PlanType.STARTER]: {
    maxChannels: 2,
    maxMessagesPerMonth: 3000,
    maxKnowledgeEntries: 100,
    hasHumanHandoff: true,
    hasCustomPrompts: true,
    hasAnalytics: true,
  },
  [PlanType.PRO]: {
    maxChannels: 5,
    maxMessagesPerMonth: 15000,
    maxKnowledgeEntries: 500,
    hasHumanHandoff: true,
    hasCustomPrompts: true,
    hasAnalytics: true,
  },
  [PlanType.ENTERPRISE]: {
    maxChannels: 20,
    maxMessagesPerMonth: 100000,
    maxKnowledgeEntries: 5000,
    hasHumanHandoff: true,
    hasCustomPrompts: true,
    hasAnalytics: true,
  },
} as const;
