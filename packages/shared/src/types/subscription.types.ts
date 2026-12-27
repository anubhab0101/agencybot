import type {
  PaymentMethod,
  PaymentStatus,
  PlanType,
  SubscriptionStatus,
} from '../constants/index.js';

export interface Subscription {
  id: string;
  businessId: string;
  plan: PlanType;
  status: SubscriptionStatus;
  currentPeriodStart: string | Date;
  currentPeriodEnd: string | Date;
  cancelAtPeriodEnd: boolean;
  trialEndsAt?: string | Date;
  maxChannels: number;
  maxMessagesPerMonth: number;
  maxKnowledgeEntries: number;
  allowedFeatures: string[];
  customerId?: string;
  subscriptionId?: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface UsageQuota {
  businessId: string;
  periodMonth: string; // "YYYY-MM"
  messagesSent: number;
  messagesLimit: number;
  knowledgeEntriesUsed: number;
  knowledgeEntriesLimit: number;
  aiTokensUsed: number;
}

export interface PaymentInvoice {
  id: string;
  businessId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod: PaymentMethod;
  invoiceUrl?: string;
  receiptNumber?: string;
  paidAt?: string | Date;
  createdAt: string | Date;
}
