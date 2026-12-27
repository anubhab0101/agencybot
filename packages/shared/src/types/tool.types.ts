import type {
  AppointmentStatus,
  LeadStage,
  OrderPaymentStatus,
  OrderStatus,
  QuoteStatus,
} from '../constants/index.js';

export interface AppointmentData {
  id?: string;
  businessId: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  serviceId?: string;
  serviceName: string;
  startTime: string; // ISO 8601 string
  endTime: string;   // ISO 8601 string
  status: AppointmentStatus;
  notes?: string;
  staffMemberId?: string;
  createdAt?: string | Date;
}

export interface OrderItem {
  itemId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface OrderData {
  id?: string;
  businessId: string;
  orderNumber?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: OrderItem[];
  totalAmount: number;
  currency: string;
  paymentStatus: OrderPaymentStatus;
  fulfillmentStatus: OrderStatus;
  deliveryNotes?: string;
  createdAt?: string | Date;
}

export interface LeadData {
  id?: string;
  businessId: string;
  name: string;
  phone: string;
  email?: string;
  sourceChannel: 'WHATSAPP' | 'INSTAGRAM' | 'WEB' | 'OTHER';
  interestedIn?: string;
  budget?: number;
  qualificationScore?: number;
  stage: LeadStage;
  tags?: string[];
  customFields?: Record<string, unknown>;
  notes?: string;
  createdAt?: string | Date;
}

export interface QuoteLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface QuoteData {
  id?: string;
  businessId: string;
  leadId?: string;
  customerName: string;
  customerPhone: string;
  lineItems: QuoteLineItem[];
  subtotal: number;
  taxRate?: number;
  taxAmount?: number;
  discountAmount?: number;
  grandTotal: number;
  currency: string;
  validUntil: string; // ISO 8601 string
  termsAndConditions?: string;
  status: QuoteStatus;
  createdAt?: string | Date;
}

export interface InventoryItem {
  id?: string;
  businessId: string;
  sku: string;
  name: string;
  description?: string;
  category?: string;
  price: number;
  currency: string;
  stockQuantity: number;
  lowStockThreshold: number;
  inStock: boolean;
  unit?: string;
  imageUrl?: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}
