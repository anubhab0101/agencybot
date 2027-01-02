import { Business, Conversation, KnowledgeEntry, Message } from '@/types';

const defaultHours = {
  open: '09:00',
  close: '17:00',
  closed: false,
};

function businessHours(value: any) {
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
  return Object.fromEntries(
    days.map((day) => [day, { ...defaultHours, ...(value?.[day] || {}), ...(day === 'sunday' && !value?.[day] ? { closed: true } : {}) }]),
  ) as Business['operatingHours'];
}

export function mapBusiness(raw: any): Business {
  const settings = raw?.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const profile = raw?.profile && typeof raw.profile === 'object' ? raw.profile : {};
  const contact = profile.contactInfo || settings.contactInfo || {};
  const channels = Array.isArray(raw?.channels) ? raw.channels : [];
  const whatsapp = channels.find((channel: any) => channel.type === 'WHATSAPP');
  const instagram = channels.find((channel: any) => channel.type === 'INSTAGRAM');
  const agentConfig = raw?.agentConfig || {};
  const counts = raw?._count || {};

  const countOrNull = (value: unknown): number | null => value === undefined || value === null ? null : Number(value);
  const storedTools = settings.tools && typeof settings.tools === 'object' ? settings.tools : {};
  const supportedLanguages = profile.supportedLanguages || settings.supportedLanguages;

  return {
    id: String(raw.id),
    name: raw.name || 'Business',
    industry: raw.industry || 'General',
    description: raw.description || '',
    address: profile.address || settings.address || '',
    phone: contact.phone || settings.phone || '',
    email: contact.email || settings.email || '',
    upiId: typeof settings.upiId === 'string' ? settings.upiId : '',
    gstin: typeof settings.gstin === 'string' ? settings.gstin : '',
    timezone: raw.timezone || profile.operatingHours?.timezone || settings.timezone || 'UTC',
    status: raw.active === false || raw.isActive === false ? 'PAUSED' : 'ACTIVE',
    operatingHours: businessHours(profile.operatingHours?.schedule || profile.operatingHours || settings.operatingHours),
    aiPersona: {
      tone: (profile.tone || settings.tone || 'FRIENDLY') as Business['aiPersona']['tone'],
      defaultLanguage: profile.defaultLanguage || settings.defaultLanguage || 'English',
      supportedLanguages: Array.isArray(supportedLanguages) ? supportedLanguages : ['English'],
      customInstructions: profile.aiInstructions || settings.customInstructions || agentConfig.systemPrompt || '',
    },
    tools: {
      appointmentBooking: Boolean(storedTools.appointmentBooking),
      productLookup: Boolean(storedTools.productLookup),
      orders: Boolean(storedTools.orders),
      quotes: Boolean(storedTools.quotes),
      leadCapture: Boolean(storedTools.leadCapture),
    },
    mediaCatalog: Array.isArray(settings.mediaCatalog)
      ? settings.mediaCatalog
          .filter((item: any) => item && typeof item.title === 'string' && typeof item.url === 'string')
          .map((item: any, idx: number) => ({
            id: String(item.id || `asset-${idx}`),
            title: String(item.title),
            type: (String(item.type || '').toUpperCase() === 'IMAGE' ? 'IMAGE' : 'PDF') as 'PDF' | 'IMAGE',
            url: String(item.url),
            fileName: item.fileName ? String(item.fileName) : undefined,
          }))
      : [],
    salesMode: String(settings.salesMode || '').toUpperCase() === 'SALES_CLOSER' ? 'SALES_CLOSER' : 'STANDARD',
    sampleChats: Array.isArray(settings.sampleChats)
      ? settings.sampleChats
          .filter((item: any) => item && (item.customerMessage || item.staffReply))
          .map((item: any, idx: number) => ({
            id: String(item.id || `sample-${idx}`),
            label: item.label ? String(item.label) : undefined,
            customerMessage: String(item.customerMessage || ''),
            staffReply: String(item.staffReply || ''),
          }))
      : [],
    wonChats: Array.isArray(settings.wonChats)
      ? settings.wonChats
          .filter((item: any) => item && typeof item.snippet === 'string')
          .map((item: any, idx: number) => ({
            id: String(item.id || `won-${idx}`),
            conversationId: String(item.conversationId || ''),
            trigger: (['MANUAL_WON', 'ORDER', 'APPOINTMENT'].includes(String(item.trigger))
              ? String(item.trigger)
              : 'MANUAL_WON') as 'MANUAL_WON' | 'ORDER' | 'APPOINTMENT',
            snippet: String(item.snippet),
            capturedAt: String(item.capturedAt || new Date().toISOString()),
          }))
      : [],
    channels: {
      whatsapp: {
        id: whatsapp?.id,
        status: whatsapp?.status,
        connected: whatsapp?.status === 'CONNECTED',
        instanceName: whatsapp?.instanceName,
        phoneNumber: whatsapp?.phoneNumber,
      },
      instagram: {
        id: instagram?.id,
        status: instagram?.status,
        connected: instagram?.status === 'CONNECTED',
        username: instagram?.username,
        pageId: instagram?.externalAccountId,
      },
    },
    metrics: {
      messagesCount: countOrNull(counts.messages),
      aiResolutionRate:
        typeof raw?.aiResolutionRate === 'number' && Number.isFinite(raw.aiResolutionRate)
          ? raw.aiResolutionRate
          : typeof settings.aiResolutionRate === 'number'
            ? settings.aiResolutionRate
            : null,
      appointmentsBooked: countOrNull(counts.appointments),
      conversationsCount: countOrNull(counts.conversations),
    },
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function mapMessage(raw: any, conversationId: string): Message {
  const senderMap: Record<string, Message['sender']> = {
    CONTACT: 'CUSTOMER',
    CUSTOMER: 'CUSTOMER',
    BOT: 'AI',
    AI: 'AI',
    USER: 'AGENT',
    HUMAN_AGENT: 'AGENT',
    SYSTEM: 'AGENT',
  };
  const rawSender = raw.senderType || raw.sender || 'CONTACT';
  const rawStatus = String(raw.status || '').toLowerCase();
  const status: Message['status'] = ['pending', 'sent', 'delivered', 'read', 'failed'].includes(rawStatus)
    ? (rawStatus as Message['status'])
    : undefined;
  const metadata = raw.aiMetadata || raw.metadata?.aiMetadata || {};
  const aiMetadata = Object.keys(metadata).length
    ? {
        intent: typeof metadata.intent === 'string' ? metadata.intent : undefined,
        confidence: typeof metadata.confidence === 'number' ? metadata.confidence : undefined,
        toolCalled: typeof metadata.toolCalled === 'string' ? metadata.toolCalled : undefined,
        latencyMs: typeof metadata.latencyMs === 'number' ? metadata.latencyMs : undefined,
      }
    : undefined;
  return {
    id: String(raw.id),
    conversationId: String(raw.conversationId || conversationId),
    sender: senderMap[rawSender] || 'CUSTOMER',
    content: raw.content || raw.textContent || '',
    mediaType: raw.mediaType?.toLowerCase(),
    mediaUrl: raw.mediaUrl || undefined,
    timestamp: raw.createdAt || raw.timestamp || new Date().toISOString(),
    status,
    aiMetadata,
  };
}

export function mapConversation(raw: any): Conversation {
  const messages = Array.isArray(raw?.messages) ? raw.messages : [];
  const lastRaw = messages[0];
  const last = lastRaw ? mapMessage(lastRaw, String(raw.id)) : null;
  const status = raw.humanTakeover === true || raw.status === 'TAKEN_OVER' || raw.status === 'HUMAN_TAKEOVER'
    ? 'HUMAN_TAKEOVER'
    : raw.status === 'CLOSED'
      ? 'RESOLVED'
      : 'AI_ACTIVE';

  return {
    id: String(raw.id),
    businessId: String(raw.businessId),
    businessName: raw.business?.name || raw.businessName || '',
    channel: raw.channel?.type || raw.platform || 'WHATSAPP',
    customer: {
      id: String(raw.contact?.id || ''),
      name: raw.contact?.name || 'Customer',
      phoneOrHandle: raw.contact?.phone || raw.contact?.externalId || raw.contact?.platformId || '',
      avatar: raw.contact?.avatarUrl || undefined,
      language: raw.contact?.preferredLanguage || 'en',
      tags: Array.isArray(raw.contact?.tags) ? raw.contact.tags : [],
      email: raw.contact?.email || undefined,
      notes: raw.contact?.notes || undefined,
    },
    status,
    lastMessage: {
      content: last?.content || '',
      sender: last?.sender || 'CUSTOMER',
      timestamp: last?.timestamp || raw.lastMessageAt || raw.updatedAt || new Date().toISOString(),
      mediaType: last?.mediaType,
    },
    unreadCount: Number(raw.unreadCount || 0),
    assignedAgent: raw.assignedAgent?.name || undefined,
    takeoverReason: raw.metadata?.handoffReason || undefined,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function mapKnowledgeEntry(raw: any): KnowledgeEntry {
  const type = String(raw.type || raw.category?.name || 'GENERAL').toUpperCase();
  const categoryMap: Record<string, KnowledgeEntry['category']> = {
    FAQ: 'FAQ',
    SERVICE: 'SERVICES',
    SERVICES: 'SERVICES',
    PRODUCT: 'PRODUCTS',
    PRODUCTS: 'PRODUCTS',
    POLICY: 'POLICIES',
    POLICIES: 'POLICIES',
    PRICING: 'FAQ',
    GENERAL: 'FAQ',
  };
  const chunks = raw._count?.chunks ?? raw.chunks?.length ?? 0;
  const indexingStatus = String(raw.metadata?.indexingStatus || '').toUpperCase();
  const embeddingStatus: KnowledgeEntry['embeddingStatus'] =
    indexingStatus === 'FAILED'
      ? 'FAILED'
      : indexingStatus === 'INDEXING'
        ? 'INDEXING'
        : indexingStatus === 'PENDING'
          ? 'PENDING'
          : chunks > 0
            ? 'EMBEDDED'
            : 'PENDING';
  return {
    id: String(raw.id),
    businessId: String(raw.businessId),
    category: categoryMap[type] || 'FAQ',
    title: raw.title || 'Untitled entry',
    content: raw.content || '',
    chunksCount: Number(chunks),
    embeddingStatus,
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}
