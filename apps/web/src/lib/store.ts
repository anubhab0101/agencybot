import { create } from 'zustand';
import { api } from './api';
import { mapBusiness, mapConversation, mapKnowledgeEntry } from './api-mappers';
import {
  Business,
  Conversation,
  Message,
  KnowledgeEntry,
  PaymentRecord,
  NotificationItem,
  ChannelType,
  ConversationStatus,
} from '@/types';
import {
  mockBusinesses,
  mockConversations,
  mockMessagesByConversation,
  mockKnowledgeEntries,
  mockNotifications,
} from './mockData';

const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

type NewBusinessInput = Pick<Business, 'name'> & Partial<Omit<Business, 'id' | 'name' | 'createdAt' | 'updatedAt'>>;
type DataLoadKey = 'businesses' | 'conversations' | 'knowledge';
type DataLoadState = { status: 'idle' | 'loading' | 'ready' | 'error'; error?: string };
type MessageLoadState = { status: 'loading' | 'ready' | 'error'; error?: string };

interface AgencyState {
  // Businesses
  businesses: Business[];
  selectedBusinessId: string; // 'ALL' or specific business ID
  dataLoad: Record<DataLoadKey, DataLoadState>;
  setDataLoadState: (key: DataLoadKey, state: DataLoadState) => void;
  setSelectedBusinessId: (id: string) => void;
  replaceBusinesses: (businesses: Business[]) => void;
  refreshBusiness: (businessId: string) => Promise<void>;
  replaceConversations: (conversations: Conversation[]) => void;
  replaceMessages: (conversationId: string, messages: Message[]) => void;
  replaceKnowledgeEntries: (entries: KnowledgeEntry[]) => void;
  updateBusiness: (id: string, updates: Partial<Business>) => Promise<void>;
  setBusinessActive: (id: string, active: boolean) => Promise<void>;
  addBusiness: (business: NewBusinessInput) => Promise<void>;
  applyChannelStatus: (businessId: string, channel: Record<string, any>) => void;

  // Conversations & Realtime
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: Record<string, Message[]>;
  messageLoad: Record<string, MessageLoadState>;
  setMessageLoadState: (conversationId: string, state: MessageLoadState) => void;
  channelFilter: 'ALL' | ChannelType;
  statusFilter: 'ALL' | ConversationStatus;
  searchFilter: string;
  isSocketConnected: boolean;

  setChannelFilter: (filter: 'ALL' | ChannelType) => void;
  setStatusFilter: (filter: 'ALL' | ConversationStatus) => void;
  setSearchFilter: (query: string) => void;
  setActiveConversationId: (id: string | null) => void;
  setSocketConnected: (connected: boolean) => void;

  // Chat Actions
  addMessage: (conversationId: string, message: Message) => void;
  takeoverConversation: (conversationId: string, agentName?: string) => Promise<void>;
  releaseToAi: (conversationId: string) => Promise<void>;
  updateConversation: (id: string, updates: Partial<Conversation>) => void;
  updateConversationLastMessage: (conversationId: string, message: Message) => void;
  typingStatus: Record<string, { sender: string; isTyping: boolean }>;
  setTypingStatus: (conversationId: string, sender: string, isTyping: boolean) => void;

  // Knowledge Base
  knowledgeEntries: KnowledgeEntry[];
  addKnowledgeEntry: (entry: Pick<KnowledgeEntry, 'businessId' | 'category' | 'title' | 'content'> & Partial<KnowledgeEntry>) => Promise<void>;
  updateKnowledgeEntry: (id: string, updates: Partial<KnowledgeEntry>) => Promise<void>;
  deleteKnowledgeEntry: (id: string) => Promise<void>;
  reindexKnowledgeEntry: (id: string) => Promise<void>;

  // Notifications
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  addNotification: (notification: NotificationItem) => void;
  markNotificationAsRead: (id: string) => void;
  clearNotifications: () => void;
}

export const useAgencyStore = create<AgencyState>((set, get) => ({
  businesses: demoMode ? mockBusinesses : [],
  selectedBusinessId: demoMode ? 'ALL' : '',
  dataLoad: {
    businesses: { status: demoMode ? 'ready' : 'idle' },
    conversations: { status: demoMode ? 'ready' : 'idle' },
    knowledge: { status: demoMode ? 'ready' : 'idle' },
  },
  setDataLoadState: (key, state) => set((current) => ({ dataLoad: { ...current.dataLoad, [key]: state } })),
  setSelectedBusinessId: (id) => set({ selectedBusinessId: id }),
  replaceBusinesses: (businesses) =>
    set((state) => ({
      businesses,
      selectedBusinessId:
        state.selectedBusinessId && state.selectedBusinessId !== 'ALL' && businesses.some((business) => business.id === state.selectedBusinessId)
          ? state.selectedBusinessId
          : 'ALL',
    })),
  replaceConversations: (conversations) =>
    set((state) => ({
      conversations,
      activeConversationId: conversations.some((conversation) => conversation.id === state.activeConversationId)
        ? state.activeConversationId
        : conversations[0]?.id || null,
    })),
  refreshBusiness: async (businessId) => {
    if (demoMode) return;
    try {
      const raw = await api.getBusinessById(businessId);
      const business = mapBusiness(raw);
      set((state) => ({ businesses: state.businesses.map((item) => (item.id === businessId ? business : item)) }));
    } catch (error) {
      console.error('Could not refresh business details', error);
      throw error;
    }
  },
  replaceMessages: (conversationId, messages) =>
    set((state) => ({ messages: { ...state.messages, [conversationId]: messages } })),
  replaceKnowledgeEntries: (knowledgeEntries) => set({ knowledgeEntries }),
  updateBusiness: async (id, updates) => {
    if (!demoMode) {
      try {
        const saved = await api.updateBusiness(id, updates);
        const business = mapBusiness(saved);
        set((state) => ({
          businesses: state.businesses.map((item) => (item.id === id ? business : item)),
        }));
        return;
      } catch (error) {
        console.error('Could not update business', error);
        throw error;
      }
    }
    set((state) => ({
      businesses: state.businesses.map((business) =>
        business.id === id ? { ...business, ...updates, updatedAt: new Date().toISOString() } : business,
      ),
    }));
  },
  setBusinessActive: async (id, active) => {
    if (!demoMode) {
      try {
        await api.setBusinessActive(id, active);
      } catch (error) {
        console.error('Could not change business activation', error);
        throw error;
      }
    }
    set((state) => ({
      businesses: state.businesses.map((business) =>
        business.id === id
          ? { ...business, status: active ? 'ACTIVE' : 'PAUSED', updatedAt: new Date().toISOString() }
          : business,
      ),
    }));
  },
  addBusiness: async (input) => {
    if (!demoMode) {
      try {
        const saved = await api.createBusiness(input);
        const mapped = mapBusiness(saved);
        set((state) => ({ businesses: [mapped, ...state.businesses] }));
        return;
      } catch (error) {
        console.error('Could not create business', error);
        throw error;
      }
    }
    const now = new Date().toISOString();
    const demoBusiness: Business = {
      id: `demo-business-${Date.now()}`,
      name: input.name,
      industry: input.industry || 'General',
      description: input.description || '',
      address: input.address || '',
      phone: input.phone || '',
      email: input.email || '',
      timezone: input.timezone || 'UTC',
      status: 'ACTIVE',
      operatingHours: input.operatingHours || {
        monday: { open: '09:00', close: '17:00', closed: false },
        tuesday: { open: '09:00', close: '17:00', closed: false },
        wednesday: { open: '09:00', close: '17:00', closed: false },
        thursday: { open: '09:00', close: '17:00', closed: false },
        friday: { open: '09:00', close: '17:00', closed: false },
        saturday: { open: '09:00', close: '17:00', closed: true },
        sunday: { open: '09:00', close: '17:00', closed: true },
      },
      aiPersona: input.aiPersona || { tone: 'FRIENDLY', defaultLanguage: 'English', supportedLanguages: ['English'], customInstructions: '' },
      tools: input.tools || { appointmentBooking: false, productLookup: false, orders: false, quotes: false, leadCapture: false },
      channels: input.channels || { whatsapp: { connected: false }, instagram: { connected: false } },
      metrics: { messagesCount: 0, aiResolutionRate: null, appointmentsBooked: 0, conversationsCount: 0 },
      createdAt: now,
      updatedAt: now,
    };
    set((state) => ({ businesses: [demoBusiness, ...state.businesses] }));
  },
  applyChannelStatus: (businessId, channel) => {
    const channelKey = String(channel.type || '').toUpperCase() === 'INSTAGRAM' ? 'instagram' : 'whatsapp';
    const status = channel.status as Business['channels']['whatsapp']['status'];
    set((state) => ({
      businesses: state.businesses.map((business) =>
        business.id === businessId
          ? {
              ...business,
              channels: {
                ...business.channels,
                [channelKey]: {
                  ...business.channels[channelKey],
                  id: String(channel.id || business.channels[channelKey].id || ''),
                  status,
                  connected: status === 'CONNECTED',
                },
              },
            }
          : business,
      ),
    }));
  },

  conversations: demoMode ? mockConversations : [],
  activeConversationId: demoMode ? mockConversations[0]?.id || null : null,
  messages: demoMode ? mockMessagesByConversation : {},
  messageLoad: demoMode
    ? Object.fromEntries(mockConversations.map((conversation) => [conversation.id, { status: 'ready' as const }]))
    : {},
  setMessageLoadState: (conversationId, state) => set((current) => ({ messageLoad: { ...current.messageLoad, [conversationId]: state } })),
  channelFilter: 'ALL',
  statusFilter: 'ALL',
  searchFilter: '',
  isSocketConnected: false,
  typingStatus: {},

  setTypingStatus: (conversationId, sender, isTyping) =>
    set((state) => ({
      typingStatus: {
        ...state.typingStatus,
        [conversationId]: { sender, isTyping },
      },
    })),

  updateConversation: (id, updates) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c
      ),
    })),

  setChannelFilter: (filter) => set({ channelFilter: filter }),
  setStatusFilter: (filter) => set({ statusFilter: filter }),
  setSearchFilter: (query) => set({ searchFilter: query }),
  setActiveConversationId: (id) =>
    set((state) => {
      // Mark unread as 0 when conversation is opened, avoiding unnecessary new references
      const needsUnreadReset = id !== null && state.conversations.some((c) => c.id === id && c.unreadCount !== 0);
      if (state.activeConversationId === id && !needsUnreadReset) {
        return state;
      }
      if (!needsUnreadReset) {
        return { activeConversationId: id };
      }
      const updatedConvs = state.conversations.map((c) =>
        c.id === id && c.unreadCount !== 0 ? { ...c, unreadCount: 0 } : c
      );
      return { activeConversationId: id, conversations: updatedConvs };
    }),
  setSocketConnected: (connected) => set({ isSocketConnected: connected }),

  addMessage: (conversationId, message) =>
    set((state) => {
      const existing = state.messages[conversationId] || [];
      if (existing.some((item) => item.id === message.id)) return state;
      const updatedMessages = {
        ...state.messages,
        [conversationId]: [...existing, message],
      };

      const updatedConvs = state.conversations.map((c) => {
        if (c.id === conversationId) {
          return {
            ...c,
            lastMessage: {
              content: message.content,
              sender: message.sender,
              timestamp: message.timestamp,
              mediaType: message.mediaType,
            },
            updatedAt: message.timestamp,
            unreadCount:
              state.activeConversationId === conversationId
                ? 0
                : message.sender === 'CUSTOMER'
                ? c.unreadCount + 1
                : c.unreadCount,
          };
        }
        return c;
      });

      return {
        messages: updatedMessages,
        conversations: updatedConvs,
      };
    }),

  takeoverConversation: async (conversationId, agentName = 'Agency Support') => {
    if (!demoMode) {
      try {
        const businessId = get().conversations.find((conversation) => conversation.id === conversationId)?.businessId;
        const saved = await api.takeoverConversation(conversationId, agentName, undefined, businessId);
        const mapped = mapConversation(saved);
        const current = get().conversations.find((conversation) => conversation.id === conversationId);
        if (current) {
          get().updateConversation(conversationId, {
            status: mapped.status,
            assignedAgent: agentName,
            takeoverReason: mapped.takeoverReason || current.takeoverReason,
            updatedAt: mapped.updatedAt || new Date().toISOString(),
          });
        }
        return;
      } catch (error) {
        console.error('Could not activate human takeover', error);
        throw error;
      }
    }
    set((state) => ({
      conversations: state.conversations.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, status: 'HUMAN_TAKEOVER', assignedAgent: agentName, takeoverReason: 'Manual takeover' }
          : conversation,
      ),
    }));
  },

  releaseToAi: async (conversationId) => {
    if (!demoMode) {
      try {
        const businessId = get().conversations.find((conversation) => conversation.id === conversationId)?.businessId;
        const saved = await api.releaseToAi(conversationId, businessId);
        const mapped = mapConversation(saved);
        get().updateConversation(conversationId, {
          status: mapped.status,
          assignedAgent: undefined,
          takeoverReason: undefined,
          updatedAt: mapped.updatedAt || new Date().toISOString(),
        });
        return;
      } catch (error) {
        console.error('Could not release conversation to AI', error);
        throw error;
      }
    }
    set((state) => ({
      conversations: state.conversations.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, status: 'AI_ACTIVE', assignedAgent: undefined, takeoverReason: undefined }
          : conversation,
      ),
    }));
  },

  updateConversationLastMessage: (conversationId, message) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              lastMessage: {
                content: message.content,
                sender: message.sender,
                timestamp: message.timestamp,
                mediaType: message.mediaType,
              },
              updatedAt: message.timestamp,
            }
          : c
      ),
    })),

  knowledgeEntries: demoMode ? mockKnowledgeEntries : [],
  addKnowledgeEntry: async (entry) => {
    if (!demoMode) {
      try {
        const created = await api.createKnowledgeEntry(entry, entry.businessId);
        const mapped = mapKnowledgeEntry(created);
        set((state) => ({ knowledgeEntries: [mapped, ...state.knowledgeEntries] }));
        return;
      } catch (error) {
        console.error('Could not create knowledge entry', error);
        throw error;
      }
    }
    const demoEntry: KnowledgeEntry = {
      id: entry.id || `demo-knowledge-${Date.now()}`,
      businessId: entry.businessId,
      category: entry.category,
      title: entry.title,
      content: entry.content,
      chunksCount: entry.chunksCount || 0,
      embeddingStatus: entry.embeddingStatus || 'PENDING',
      updatedAt: entry.updatedAt || new Date().toISOString(),
    };
    set((state) => ({ knowledgeEntries: [demoEntry, ...state.knowledgeEntries] }));
  },
  updateKnowledgeEntry: async (id, updates) => {
    if (!demoMode) {
      try {
        const current = get().knowledgeEntries.find((entry) => entry.id === id);
        if (!current) throw new Error('Knowledge entry is no longer available. Refresh the page and try again.');
        const saved = await api.updateKnowledgeEntry(id, updates, current.businessId);
        const mapped = mapKnowledgeEntry(saved);
        set((state) => ({
          knowledgeEntries: state.knowledgeEntries.map((entry) => (entry.id === id ? mapped : entry)),
        }));
        return;
      } catch (error) {
        console.error('Could not update knowledge entry', error);
        throw error;
      }
    }
    set((state) => ({
      knowledgeEntries: state.knowledgeEntries.map((entry) =>
        entry.id === id ? { ...entry, ...updates, updatedAt: new Date().toISOString() } : entry,
      ),
    }));
  },
  deleteKnowledgeEntry: async (id) => {
    if (!demoMode) {
      try {
        const current = get().knowledgeEntries.find((entry) => entry.id === id);
        if (!current) throw new Error('Knowledge entry is no longer available. Refresh the page and try again.');
        await api.deleteKnowledgeEntry(id, current.businessId);
      } catch (error) {
        console.error('Could not delete knowledge entry', error);
        throw error;
      }
    }
    set((state) => ({
      knowledgeEntries: state.knowledgeEntries.filter((entry) => entry.id !== id),
    }));
  },
  reindexKnowledgeEntry: async (id) => {
    const current = get().knowledgeEntries.find((entry) => entry.id === id);
    if (!current) throw new Error('Knowledge entry is no longer available. Refresh the page and try again.');
    if (demoMode) {
      set((state) => ({
        knowledgeEntries: state.knowledgeEntries.map((entry) =>
          entry.id === id ? { ...entry, embeddingStatus: 'EMBEDDED', updatedAt: new Date().toISOString() } : entry,
        ),
      }));
      return;
    }
    try {
      const result = await api.reindexKnowledgeEntry(id, current.businessId);
      set((state) => ({
        knowledgeEntries: state.knowledgeEntries.map((entry) =>
          entry.id === id
            ? { ...entry, chunksCount: result.chunksCount, embeddingStatus: 'EMBEDDED', updatedAt: new Date().toISOString() }
            : entry,
        ),
      }));
    } catch (error) {
      console.error('Could not re-index knowledge entry', error);
      throw error;
    }
  },

  notifications: demoMode ? mockNotifications : [],
  unreadNotificationCount: demoMode ? mockNotifications.filter((n) => !n.read).length : 0,
  addNotification: (notification) =>
    set((state) => ({
      notifications: [notification, ...state.notifications],
      unreadNotificationCount: state.unreadNotificationCount + 1,
    })),
  markNotificationAsRead: (id) =>
    set((state) => {
      const updated = state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
      return {
        notifications: updated,
        unreadNotificationCount: updated.filter((n) => !n.read).length,
      };
    }),
  clearNotifications: () =>
    set({
      notifications: [],
      unreadNotificationCount: 0,
    }),
}));
