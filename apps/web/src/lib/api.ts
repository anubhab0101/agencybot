'use client';

import { Business, Conversation, KnowledgeEntry, Message, PaymentRecord } from '@/types';
import {
  AppSession,
  SessionTokens,
  clearSession,
  getAccessToken,
  getRefreshToken,
  saveSession,
  updateSessionTokens,
} from './session';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');

interface FetchOptions extends RequestInit {
  businessId?: string;
}

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshPromise: Promise<boolean> | null = null;

function parseResponse(text: string): any {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function unwrapResponse<T>(payload: any): T {
  return payload && typeof payload === 'object' && 'data' in payload
    ? (payload.data as T)
    : (payload as T);
}

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!response.ok) {
          clearSession();
          return false;
        }
        const tokens = unwrapResponse<SessionTokens>(parseResponse(await response.text()));
        if (!tokens?.accessToken || !updateSessionTokens(tokens)) {
          clearSession();
          return false;
        }
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

async function fetchJson<T>(endpoint: string, options?: FetchOptions, canRefresh = true): Promise<T> {
  const { businessId, headers: inputHeaders, ...requestOptions } = options || {};
  const headers = new Headers(inputHeaders);
  headers.set('Accept', 'application/json');
  if (requestOptions.body !== undefined && !(requestOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (businessId && businessId !== 'ALL') headers.set('X-Business-ID', businessId);

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...requestOptions,
    headers,
  });

  if (
    response.status === 401 &&
    canRefresh &&
    endpoint !== '/auth/login' &&
    endpoint !== '/auth/register' &&
    endpoint !== '/auth/refresh' &&
    (await refreshAccessToken())
  ) {
    return fetchJson<T>(endpoint, options, false);
  }

  if (response.status === 204) return undefined as T;

  const payload = parseResponse(await response.text());
  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload
        ? payload.message || payload.error || response.statusText
        : payload || response.statusText;
    throw new ApiError(
      Array.isArray(message) ? message.join(', ') : String(message || 'API request failed'),
      response.status,
    );
  }

  return unwrapResponse<T>(payload);
}

// Only application-generated API paths (never a message's media URL) receive credentials.
export async function fetchAttachment(conversationId: string, messageId: string, businessId: string, signal: AbortSignal): Promise<Blob> {
  const endpoint = `${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/attachment`;
  const load = () => {
    const token = getAccessToken();
    if (!token) throw new ApiError('Sign in to view this attachment', 401);
    return fetch(endpoint, { headers: { Authorization: `Bearer ${token}`, 'X-Business-ID': businessId }, signal, cache: 'no-store', redirect: 'error' });
  };
  let response = await load();
  if (response.status === 401 && await refreshAccessToken()) response = await load();
  if (!response.ok) throw new ApiError('Attachment unavailable', response.status);
  return response.blob();
}

export const api = {
  login: async (email: string, password: string) => {
    const result = await fetchJson<Omit<AppSession, 'tokens'> & { user: AppSession['user']; tokens: SessionTokens }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
    );
    const session: AppSession = { user: result.user, tokens: result.tokens };
    saveSession(session);
    return session;
  },
  register: async (data: { email: string; password: string; name: string; phone?: string; businessName?: string }) => {
    const result = await fetchJson<AppSession>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    saveSession(result);
    return result;
  },
  getMe: () => fetchJson<AppSession['user']>('/auth/me'),
  logout: async () => {
    try {
      await fetchJson<{ success: boolean }>('/auth/logout', { method: 'POST' });
    } finally {
      clearSession();
    }
  },

  // Businesses
  getBusinesses: () => fetchJson<Business[]>('/businesses'),
  getCurrentBusiness: () => fetchJson<Business>('/businesses/current'),
  getBusinessById: (id: string) => fetchJson<Business>(`/businesses/${encodeURIComponent(id)}`),
  getBusinessStats: (id: string) => fetchJson<{
    businessId: string;
    totalConversations: number;
    openConversations: number;
    humanTakeoverConversations: number;
    totalContacts: number;
    activeChannels: number;
    messagesToday: number;
  }>(`/businesses/${encodeURIComponent(id)}/stats`),
  verifyBusinessDetails: (id: string) => fetchJson<{
    score: number;
    summary: string;
    missingCritical: string[];
    suggestions: Array<{ area: string; recommendation: string; example?: string }>;
    readyForLiveChat: boolean;
  }>(`/businesses/${encodeURIComponent(id)}/verify-details`, { method: 'POST' }),
  createBusiness: (data: Partial<Business>) => {
    const settings = {
      address: data.address,
      phone: data.phone,
      email: data.email,
      operatingHours: data.operatingHours,
      tone: data.aiPersona?.tone,
      defaultLanguage: data.aiPersona?.defaultLanguage,
      supportedLanguages: data.aiPersona?.supportedLanguages,
      customInstructions: data.aiPersona?.customInstructions,
      tools: data.tools,
    };
    return fetchJson<Business>('/businesses', {
      method: 'POST',
      body: JSON.stringify({
        name: data.name,
        description: data.description,
        industry: data.industry,
        timezone: data.timezone,
        settings,
      }),
    });
  },
  updateBusiness: (id: string, data: Partial<Business>) => {
    const hasSettings =
      data.aiPersona !== undefined ||
      data.tools !== undefined ||
      data.mediaCatalog !== undefined ||
      data.salesMode !== undefined ||
      data.sampleChats !== undefined ||
      data.address !== undefined ||
      data.phone !== undefined ||
      data.email !== undefined ||
      data.upiId !== undefined ||
      data.gstin !== undefined ||
      data.operatingHours !== undefined;
    const settings = hasSettings
      ? {
          ...(data.address !== undefined ? { address: data.address } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          ...(data.upiId !== undefined ? { upiId: data.upiId } : {}),
          ...(data.gstin !== undefined ? { gstin: data.gstin } : {}),
          ...(data.operatingHours !== undefined ? { operatingHours: data.operatingHours } : {}),
          ...(data.aiPersona?.tone !== undefined ? { tone: data.aiPersona.tone } : {}),
          ...(data.aiPersona?.defaultLanguage !== undefined ? { defaultLanguage: data.aiPersona.defaultLanguage } : {}),
          ...(data.aiPersona?.supportedLanguages !== undefined ? { supportedLanguages: data.aiPersona.supportedLanguages } : {}),
          ...(data.aiPersona?.customInstructions !== undefined ? { customInstructions: data.aiPersona.customInstructions } : {}),
          ...(data.tools !== undefined ? { tools: data.tools } : {}),
          ...(data.mediaCatalog !== undefined ? { mediaCatalog: data.mediaCatalog } : {}),
          ...(data.salesMode !== undefined ? { salesMode: data.salesMode } : {}),
          ...(data.sampleChats !== undefined ? { sampleChats: data.sampleChats } : {}),
        }
      : undefined;
    return fetchJson<Business>(`/businesses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: data.name,
        description: data.description,
        industry: data.industry,
        timezone: data.timezone,
        settings,
      }),
    });
  },
  setBusinessActive: (id: string, active: boolean) =>
    fetchJson<Business>(`/businesses/${encodeURIComponent(id)}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  setBusinessAutomation: (id: string, automationEnabled: boolean) =>
    fetchJson<Business>(`/businesses/${encodeURIComponent(id)}/automation`, {
      method: 'PATCH',
      body: JSON.stringify({ automationEnabled }),
    }),

  // Conversations
  getConversations: async (businessId?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    const result = await fetchJson<{ data: Conversation[] }>(`/conversations?${query.toString()}`, { businessId });
    return result.data;
  },
  getMessages: async (conversationId: string, businessId?: string) => {
    const result = await fetchJson<{ data: Message[] }>(
      `/conversations/${encodeURIComponent(conversationId)}/messages`,
      { businessId },
    );
    return result.data;
  },
  sendMessage: (conversationId: string, content: string, _agentName?: string, businessId?: string) =>
    fetchJson<Message>(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
      businessId,
    }),
  takeoverConversation: (conversationId: string, _agentName?: string, _reason?: string, businessId?: string) =>
    fetchJson<Conversation>(`/conversations/${encodeURIComponent(conversationId)}/takeover`, {
      method: 'POST',
      businessId,
    }),
  releaseToAi: (conversationId: string, businessId?: string) =>
    fetchJson<Conversation>(`/conversations/${encodeURIComponent(conversationId)}/release`, {
      method: 'POST',
      businessId,
    }),
  closeConversation: (conversationId: string, businessId?: string) =>
    fetchJson<Conversation>(`/conversations/${encodeURIComponent(conversationId)}/close`, {
      method: 'POST',
      businessId,
    }),
  markConversationWon: (conversationId: string, businessId?: string) =>
    fetchJson<{ success: boolean; totalWonChats: number }>(
      `/conversations/${encodeURIComponent(conversationId)}/mark-won`,
      { method: 'POST', businessId },
    ),

  // Knowledge Base
  getKnowledgeEntries: async (businessId?: string) => {
    const result = await fetchJson<{ entries?: any[]; data?: any[] }>(
      '/knowledge/entries?limit=100&offset=0',
      { businessId },
    );
    return result.entries || result.data || [];
  },
  createKnowledgeEntry: (data: Partial<KnowledgeEntry>, businessId?: string) =>
    fetchJson<KnowledgeEntry>('/knowledge/entries', {
      method: 'POST',
      body: JSON.stringify({
        title: data.title,
        content: data.content,
        type: ({ FAQ: 'FAQ', SERVICES: 'SERVICE', PRODUCTS: 'PRODUCT', POLICIES: 'POLICY' } as const)[data.category || 'FAQ'],
      }),
      businessId,
    }),
  updateKnowledgeEntry: (id: string, data: Partial<KnowledgeEntry>, businessId?: string) =>
    fetchJson<KnowledgeEntry>(`/knowledge/entries/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: data.title,
        content: data.content,
        type: data.category
          ? ({ FAQ: 'FAQ', SERVICES: 'SERVICE', PRODUCTS: 'PRODUCT', POLICIES: 'POLICY' } as const)[data.category]
          : undefined,
      }),
      businessId,
    }),
  deleteKnowledgeEntry: (id: string, businessId?: string) =>
    fetchJson<void>(`/knowledge/entries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      businessId,
    }),
  reindexKnowledgeEntry: (id: string, businessId?: string) =>
    fetchJson<{ success: boolean; chunksCount: number }>(
      `/knowledge/entries/${encodeURIComponent(id)}/reindex`,
      { method: 'POST', businessId },
    ),

  // Channels
  getChannels: (businessId?: string) => fetchJson<any[]>('/channels', { businessId }),
  connectChannel: (data: unknown, businessId?: string) =>
    fetchJson<any>('/channels/connect', { method: 'POST', body: JSON.stringify(data), businessId }),
  getChannelQrCode: (id: string, businessId?: string) =>
    fetchJson<{ qrCode: string | null; status: string }>(`/channels/${encodeURIComponent(id)}/qr`, { businessId }),
  getChannelStatus: (id: string, businessId?: string) =>
    fetchJson<any>(`/channels/${encodeURIComponent(id)}/status`, { businessId }),
  disconnectChannel: (id: string, businessId?: string) =>
    fetchJson<any>(`/channels/${encodeURIComponent(id)}/disconnect`, { method: 'POST', businessId }),

  // WhatsApp (in-process Baileys) — direct WhatsApp inside the app, no Evolution server needed
  whatsAppConnect: (businessId?: string, instanceName?: string) =>
    fetchJson<{ instanceName: string; status: string; qrCode: string | null; pairedNumber: string | null }>(
      '/channels/whatsapp/connect',
      { method: 'POST', body: JSON.stringify({ type: 'WHATSAPP', name: instanceName || 'WhatsApp Business' }), businessId },
    ),
  whatsAppQr: (businessId?: string) =>
    fetchJson<{ qrCode: string | null; status: string; pairedNumber: string | null }>(
      '/channels/whatsapp/qr',
      { businessId },
    ),
  whatsAppStatus: (businessId?: string) =>
    fetchJson<{ connected: boolean; pairedNumber: string | null; status: string; qrCode: string | null }>(
      '/channels/whatsapp/status',
      { businessId },
    ),
  whatsAppReconnect: (businessId?: string) =>
    fetchJson<{ success: boolean }>('/channels/whatsapp/reconnect', { method: 'POST', businessId }),
  whatsAppDisconnect: (businessId?: string) =>
    fetchJson<{ success: boolean }>('/channels/whatsapp/disconnect', { method: 'POST', businessId }),
  whatsAppSendText: (number: string, text: string, businessId?: string) =>
    fetchJson<{ success: boolean; messageId: string | null }>(
      '/channels/whatsapp/send',
      { method: 'POST', body: JSON.stringify({ number, text }), businessId },
    ),
  whatsAppSendMedia: (number: string, mediaUrl: string, caption?: string, businessId?: string) =>
    fetchJson<{ success: boolean; messageId: string | null }>(
      '/channels/whatsapp/send-media',
      { method: 'POST', body: JSON.stringify({ number, mediaUrl, caption }), businessId },
    ),
  whatsAppSendDocument: (
    payload: {
      number: string;
      documentUrl?: string;
      documentBase64?: string;
      fileName?: string;
      mimetype?: string;
      caption?: string;
    },
    businessId?: string,
  ) =>
    fetchJson<{ success: boolean; messageId: string | null; fileName: string }>(
      '/channels/whatsapp/send-document',
      { method: 'POST', body: JSON.stringify(payload), businessId },
    ),
  whatsAppPairingCode: (phone: string, businessId?: string) =>
    fetchJson<{ pairingCode: string; phone: string }>(
      '/channels/whatsapp/pairing-code',
      { method: 'POST', body: JSON.stringify({ phone }), businessId },
    ),

  // Subscriptions & Payments
  getSubscription: (businessId?: string) => fetchJson<any>('/subscriptions', { businessId }),
  updateSubscriptionPlan: (
    payload: {
      plan?: string;
      billingCycle?: 'TRIAL' | 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY';
      status?: 'TRIAL' | 'ACTIVE' | 'PAUSED' | 'CANCELLED' | 'PAST_DUE' | 'EXPIRED';
      renewalDate?: string;
      maxChannels?: number;
      maxConversationsPerMonth?: number;
      notes?: string;
    },
    businessId?: string,
  ) =>
    fetchJson<any>('/subscriptions/plan', {
      method: 'PUT',
      body: JSON.stringify(payload),
      businessId,
    }),
  getPayments: (businessId?: string) => fetchJson<PaymentRecord[]>('/subscriptions/payments', { businessId }),
  recordPayment: (subscriptionId: string, payment: Partial<PaymentRecord>, businessId?: string) =>
    fetchJson<PaymentRecord>(`/subscriptions/${encodeURIComponent(subscriptionId)}/payments`, {
      method: 'POST',
      body: JSON.stringify({
        amount: payment.amount,
        currency: payment.currency || 'USD',
        paymentMethod:
          payment.method === 'CASH'
            ? 'CASH'
            : payment.method === 'STRIPE'
              ? 'STRIPE'
              : payment.method === 'UPI'
                ? 'RAZORPAY'
                : 'MANUAL_TRANSFER',
        referenceNote: [payment.referenceNumber, payment.notes].filter(Boolean).join(' — '),
        paidAt: payment.recordedAt,
      }),
      businessId,
    }),
  verifyPayment: (paymentId: string, status: 'APPROVED' | 'REJECTED', note?: string) =>
    fetchJson<PaymentRecord>(`/subscriptions/payments/${encodeURIComponent(paymentId)}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  // Growth & Automation (BisbBot v2)
  getAnalytics: (businessId?: string) =>
    fetchJson<{
      followUpsEnabled: boolean;
      dailySummaryEnabled: boolean;
      upiId: string;
      totalConversations: number;
      aiResolvedCount: number;
      aiResolutionRate: number;
      totalAppointments: number;
      totalOrders: number;
      totalLeads: number;
      peakHours: Array<{ hour: number; count: number }>;
      topUnansweredQuestions: Array<{ question: string; count: number }>;
    }>('/automation/analytics', { businessId }),
  updateAutomationSettings: (
    payload: { followUpsEnabled?: boolean; dailySummaryEnabled?: boolean; upiId?: string },
    businessId?: string,
  ) =>
    fetchJson<{ success: boolean; followUpsEnabled: boolean; dailySummaryEnabled: boolean; upiId: string }>(
      '/automation/settings',
      { method: 'PATCH', body: JSON.stringify(payload), businessId },
    ),
  sendDailySummaryNow: (businessId?: string) =>
    fetchJson<{ sent: boolean; reason?: string; summaryText?: string }>(
      '/automation/daily-summary/send-now',
      { method: 'POST', businessId },
    ),
  getBroadcastStatus: (businessId?: string) =>
    fetchJson<{
      campaigns: Array<{
        id: string;
        message: string;
        status: string;
        totalRecipients: number;
        sentCount: number;
        failedCount: number;
        pendingCount: number;
        dailyLimit: number;
        sentToday: number;
        createdAt: string;
      }>;
    }>('/automation/broadcasts', { businessId }),
  startBroadcast: (
    payload: {
      message: string;
      targetSegment?: 'LATEST' | 'OPEN' | 'RECENT_30D';
      mediaUrl?: string;
      mediaType?: 'IMAGE' | 'PDF';
    },
    businessId?: string,
  ) =>
    fetchJson<{
      id: string;
      status: string;
      totalRecipients: number;
      dailyLimit: number;
      delaysSeconds: number[];
    }>('/automation/broadcast', {
      method: 'POST',
      body: JSON.stringify(payload),
      businessId,
    }),
  createOnboardingLink: (businessId?: string) =>
    fetchJson<{ token: string; path: string; expiresAt: string }>(
      '/automation/onboarding-link',
      { method: 'POST', businessId },
    ),

  // Public Seller Onboarding Wizard (token-gated, no admin login)
  onboardingGet: async (token: string) => {
    const res = await fetch(`${API_BASE_URL}/onboarding/${encodeURIComponent(token)}`, { cache: 'no-store' });
    const data = parseResponse(await res.text());
    if (!res.ok) throw new ApiError(data?.message || 'Invalid or expired onboarding link', res.status);
    return unwrapResponse<{
      businessName: string;
      description: string;
      phone: string;
      email: string;
      upiId: string;
      gstin: string;
      whatsAppStatus: { connected: boolean; status: string; pairedNumber?: string | null };
    }>(data);
  },
  onboardingSave: async (
    token: string,
    payload: {
      description?: string;
      phone?: string;
      email?: string;
      upiId?: string;
      gstin?: string;
      faqTitle?: string;
      faqContent?: string;
    },
  ) => {
    const res = await fetch(`${API_BASE_URL}/onboarding/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = parseResponse(await res.text());
    if (!res.ok) throw new ApiError(data?.message || 'Could not save details', res.status);
    return unwrapResponse<{ success: boolean }>(data);
  },
  onboardingQr: async (token: string) => {
    const res = await fetch(`${API_BASE_URL}/onboarding/${encodeURIComponent(token)}/whatsapp-qr`, {
      method: 'POST',
    });
    const data = parseResponse(await res.text());
    if (!res.ok) throw new ApiError(data?.message || 'Could not generate WhatsApp QR', res.status);
    return unwrapResponse<{ qrCode: string | null; status: string }>(data);
  },
  onboardingStatus: async (token: string) => {
    const res = await fetch(`${API_BASE_URL}/onboarding/${encodeURIComponent(token)}/whatsapp-status`, {
      cache: 'no-store',
    });
    const data = parseResponse(await res.text());
    if (!res.ok) throw new ApiError(data?.message || 'Could not check WhatsApp status', res.status);
    return unwrapResponse<{ connected: boolean; status: string; pairedNumber?: string | null }>(data);
  },
};
