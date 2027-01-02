export type ChannelType = 'WHATSAPP' | 'INSTAGRAM';
export type ConversationStatus = 'AI_ACTIVE' | 'HUMAN_TAKEOVER' | 'RESOLVED';
export type SenderType = 'CUSTOMER' | 'AI' | 'AGENT';
export type BusinessTone = 'FORMAL' | 'FRIENDLY' | 'CASUAL' | 'EMPATHETIC' | 'HUMAN';
export type KnowledgeCategory = 'FAQ' | 'SERVICES' | 'PRODUCTS' | 'POLICIES';
export type EmbeddingStatus = 'PENDING' | 'INDEXING' | 'EMBEDDED' | 'FAILED';
export type PlanTier = 'FREE' | 'STARTER' | 'GROWTH' | 'PRO' | 'ENTERPRISE';
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'UPI' | 'STRIPE';

export interface BusinessOperatingHours {
  open: string;
  close: string;
  closed: boolean;
}

export interface BusinessMediaAsset {
  id: string;
  title: string;
  type: 'PDF' | 'IMAGE';
  url: string;
  fileName?: string;
}

export interface SampleChatExample {
  id: string;
  label?: string;
  customerMessage: string;
  staffReply: string;
}

export interface WonChatExample {
  id: string;
  conversationId: string;
  trigger: 'MANUAL_WON' | 'ORDER' | 'APPOINTMENT';
  snippet: string;
  capturedAt: string;
}

export interface Business {
  id: string;
  name: string;
  industry: string;
  description: string;
  address: string;
  phone: string;
  email: string;
  upiId?: string;
  gstin?: string;
  timezone: string;
  status: 'ACTIVE' | 'PAUSED' | 'TRIAL';
  operatingHours: {
    monday: BusinessOperatingHours;
    tuesday: BusinessOperatingHours;
    wednesday: BusinessOperatingHours;
    thursday: BusinessOperatingHours;
    friday: BusinessOperatingHours;
    saturday: BusinessOperatingHours;
    sunday: BusinessOperatingHours;
  };
  aiPersona: {
    tone: BusinessTone;
    defaultLanguage: string;
    supportedLanguages: string[];
    customInstructions: string;
  };
  tools: {
    appointmentBooking: boolean;
    productLookup: boolean;
    orders: boolean;
    quotes: boolean;
    leadCapture: boolean;
  };
  mediaCatalog?: BusinessMediaAsset[];
  salesMode?: 'STANDARD' | 'SALES_CLOSER';
  sampleChats?: SampleChatExample[];
  wonChats?: WonChatExample[];
  channels: {
    whatsapp: {
      connected: boolean;
      id?: string;
      status?: 'CONNECTED' | 'DISCONNECTED' | 'QR_READY' | 'ERROR';
      instanceName?: string;
      phoneNumber?: string;
      qrCode?: string;
      battery?: number;
    };
    instagram: {
      connected: boolean;
      id?: string;
      status?: 'CONNECTED' | 'DISCONNECTED' | 'QR_READY' | 'ERROR';
      username?: string;
      pageId?: string;
    };
  };
  metrics: {
    messagesCount: number | null;
    aiResolutionRate: number | null;
    appointmentsBooked: number | null;
    conversationsCount: number | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phoneOrHandle: string;
  avatar?: string;
  language: string;
  tags: string[];
  notes?: string;
  email?: string;
}

export interface Message {
  id: string;
  conversationId: string;
  sender: SenderType;
  content: string;
  mediaType?: 'text' | 'image' | 'audio' | 'document';
  mediaUrl?: string;
  mediaDuration?: number;
  aiMetadata?: {
    intent?: string;
    confidence?: number;
    toolCalled?: string;
    latencyMs?: number;
  };
  timestamp: string;
  status?: 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export interface Conversation {
  id: string;
  businessId: string;
  businessName: string;
  channel: ChannelType;
  customer: Customer;
  status: ConversationStatus;
  lastMessage: {
    content: string;
    sender: SenderType;
    timestamp: string;
    mediaType?: 'text' | 'image' | 'audio' | 'document';
  };
  unreadCount: number;
  assignedAgent?: string;
  takeoverReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentRecord {
  id: string;
  conversationId: string;
  customerName: string;
  service: string;
  dateTime: string;
  status: 'CONFIRMED' | 'PENDING' | 'CANCELLED';
  price?: number;
}

export interface LeadRecord {
  id: string;
  conversationId: string;
  customerName: string;
  intent: string;
  estimatedValue?: number;
  status: 'NEW' | 'CONTACTED' | 'CONVERTED';
}

export interface KnowledgeEntry {
  id: string;
  businessId: string;
  category: KnowledgeCategory;
  title: string;
  content: string;
  chunksCount: number;
  embeddingStatus: EmbeddingStatus;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  subscriptionId: string;
  businessId: string;
  businessName: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  referenceNumber: string;
  notes?: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'CONFIRMED';
  recordedAt: string;
}

export interface Subscription {
  id: string;
  businessId: string;
  businessName: string;
  plan: PlanTier;
  status: 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED' | 'TRIAL';
  monthlyFee: number;
  currency: string;
  billingCycle: 'TRIAL' | 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY';
  nextRenewalDate: string;
  conversationsLimit: number;
  conversationsUsed: number | null;
  payments: PaymentRecord[];
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'takeover' | 'payment' | 'channel' | 'info';
  timestamp: string;
  read: boolean;
  linkUrl?: string;
}
