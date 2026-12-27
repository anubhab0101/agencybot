import { Injectable, Logger } from '@nestjs/common';

export interface NormalizedMessageMedia {
  url?: string;
  mimeType: string;
  caption?: string;
  fileName?: string;
  fileSize?: number;
  base64?: string;
}

export interface NormalizedMessageLocation {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}

export interface NormalizedMessage {
  id: string;
  externalId: string;
  businessId: string;
  channelId: string;
  channelType: 'WHATSAPP' | 'INSTAGRAM';
  senderExternalId: string;
  senderName?: string;
  recipientExternalId: string;
  direction: 'INBOUND' | 'OUTBOUND';
  contentType:
    | 'TEXT'
    | 'IMAGE'
    | 'AUDIO'
    | 'VIDEO'
    | 'DOCUMENT'
    | 'LOCATION'
    | 'INTERACTIVE';
  text?: string;
  media?: NormalizedMessageMedia;
  location?: NormalizedMessageLocation;
  isFromMe: boolean;
  timestamp: Date;
  rawPayload: Record<string, any>;
}

@Injectable()
export class MessageNormalizer {
  private readonly logger = new Logger(MessageNormalizer.name);

  /**
   * Normalizes an Evolution API / Baileys WhatsApp webhook event
   */
  normalizeWhatsAppPayload(
    payload: Record<string, any>,
    channelId: string,
    businessId: string
  ): NormalizedMessage | null {
    try {
      const event = String(payload.event || '').toLowerCase();
      if (event && !event.includes('message')) return null;
      const data = payload.data || payload;
      const key = data.key || {};
      const messageContent = data.message || {};
      if (!Object.keys(messageContent).length && typeof data.text !== 'string') return null;

      // Ignore messages sent by ourselves unless explicitly tracking outbound
      const isFromMe = Boolean(key.fromMe);
      const externalId = key.id || `wa_${Date.now()}_${Math.random().toString(36).substring(7)}`;

      const remoteJid = String(key.remoteJid || '');
      if (!remoteJid || remoteJid.endsWith('@g.us')) return null;
      // Preserve provider identity suffixes; LID identifiers are not phone numbers.
      const senderPhone = remoteJid.endsWith('@lid')
        ? remoteJid
        : remoteJid.replace(/@.+$/, '');
      const senderName = data.pushName || undefined;

      // Extract content type and body
      let contentType: NormalizedMessage['contentType'] = 'TEXT';
      let text = '';
      let media: NormalizedMessageMedia | undefined;
      let location: NormalizedMessageLocation | undefined;

      if (messageContent.conversation) {
        contentType = 'TEXT';
        text = messageContent.conversation;
      } else if (messageContent.extendedTextMessage) {
        contentType = 'TEXT';
        text = messageContent.extendedTextMessage.text || '';
      } else if (messageContent.imageMessage) {
        contentType = 'IMAGE';
        const img = messageContent.imageMessage;
        text = img.caption || '';
        media = {
          url: img.url || data.mediaUrl || (data.base64 ? `data:${img.mimetype};base64,${data.base64}` : undefined),
          mimeType: img.mimetype || 'image/jpeg',
          caption: img.caption,
          base64: data.base64,
        };
      } else if (messageContent.audioMessage) {
        contentType = 'AUDIO';
        const audio = messageContent.audioMessage;
        media = {
          url: audio.url || data.mediaUrl,
          mimeType: audio.mimetype || 'audio/ogg',
        };
      } else if (messageContent.videoMessage) {
        contentType = 'VIDEO';
        const vid = messageContent.videoMessage;
        text = vid.caption || '';
        media = {
          url: vid.url || data.mediaUrl,
          mimeType: vid.mimetype || 'video/mp4',
          caption: vid.caption,
        };
      } else if (messageContent.documentMessage) {
        contentType = 'DOCUMENT';
        const doc = messageContent.documentMessage;
        text = doc.caption || doc.title || '';
        media = {
          url: doc.url || data.mediaUrl,
          mimeType: doc.mimetype || 'application/pdf',
          fileName: doc.fileName || doc.title,
        };
      } else if (messageContent.locationMessage) {
        contentType = 'LOCATION';
        const loc = messageContent.locationMessage;
        location = {
          latitude: loc.degreesLatitude,
          longitude: loc.degreesLongitude,
          name: loc.name,
          address: loc.address,
        };
        text = loc.name || `Location: (${loc.degreesLatitude}, ${loc.degreesLongitude})`;
      } else if (messageContent.buttonsResponseMessage) {
        contentType = 'INTERACTIVE';
        text =
          messageContent.buttonsResponseMessage.selectedDisplayText ||
          messageContent.buttonsResponseMessage.selectedButtonId ||
          '';
      } else if (messageContent.listResponseMessage) {
        contentType = 'INTERACTIVE';
        text =
          messageContent.listResponseMessage.title ||
          messageContent.listResponseMessage.singleSelectReply?.selectedRowId ||
          '';
      } else {
        // Fallback text extraction
        text =
          typeof data.text === 'string'
            ? data.text
            : JSON.stringify(messageContent);
      }

      // Parse timestamp
      let messageDate = new Date();
      if (data.messageTimestamp) {
        const ts = Number(data.messageTimestamp);
        // If in seconds (standard unix) convert to ms
        const parsedDate = new Date(ts < 1e11 ? ts * 1000 : ts);
        if (Number.isFinite(parsedDate.getTime())) messageDate = parsedDate;
      }

      return {
        id: `msg_${externalId}`,
        externalId,
        businessId,
        channelId,
        channelType: 'WHATSAPP',
        senderExternalId: senderPhone,
        senderName,
        recipientExternalId: key.participant || 'business',
        direction: isFromMe ? 'OUTBOUND' : 'INBOUND',
        contentType,
        text: text.trim(),
        media,
        location,
        isFromMe,
        timestamp: messageDate,
        rawPayload: { event: event || 'messages.upsert', externalId, contentType },
      };
    } catch {
      this.logger.error('Failed to normalize an inbound WhatsApp event.');
      return null;
    }
  }

  /**
   * Normalizes a Meta Instagram Graph API webhook event
   */
  normalizeInstagramPayload(
    entry: Record<string, any>,
    channelId: string,
    businessId: string
  ): NormalizedMessage | null {
    try {
      const messaging = entry.messaging?.[0] || entry;
      if (!messaging) return null;

      const senderId = messaging.sender?.id;
      const recipientId = messaging.recipient?.id;
      const message = messaging.message;

      if (!message || !senderId || message.is_echo === true) return null;

      const externalId = message.mid || `ig_${Date.now()}`;
      let contentType: NormalizedMessage['contentType'] = 'TEXT';
      let text = message.text || '';
      let media: NormalizedMessageMedia | undefined;

      // Handle attachments (images, reels, shares, voice notes)
      if (message.attachments && message.attachments.length > 0) {
        const att = message.attachments[0];
        const attType = att.type?.toLowerCase();

        if (attType === 'image') {
          contentType = 'IMAGE';
          media = {
            url: att.payload?.url,
            mimeType: 'image/jpeg',
          };
        } else if (attType === 'audio') {
          contentType = 'AUDIO';
          media = {
            url: att.payload?.url,
            mimeType: 'audio/mp4',
          };
        } else if (attType === 'video') {
          contentType = 'VIDEO';
          media = {
            url: att.payload?.url,
            mimeType: 'video/mp4',
          };
        } else {
          contentType = 'DOCUMENT';
          media = {
            url: att.payload?.url,
            mimeType: 'application/octet-stream',
          };
        }
      }

      if (message.quick_reply) {
        contentType = 'INTERACTIVE';
        text = message.quick_reply.payload || message.text || '';
      }

      const parsedTimestamp = messaging.timestamp ? new Date(Number(messaging.timestamp)) : new Date();
      const timestamp = Number.isFinite(parsedTimestamp.getTime()) ? parsedTimestamp : new Date();

      return {
        id: `msg_${externalId}`,
        externalId,
        businessId,
        channelId,
        channelType: 'INSTAGRAM',
        senderExternalId: senderId,
        recipientExternalId: recipientId || 'business',
        direction: 'INBOUND',
        contentType,
        text: text.trim(),
        media,
        isFromMe: false,
        timestamp,
        rawPayload: { externalId, contentType },
      };
    } catch {
      this.logger.error('Failed to normalize an inbound Instagram event.');
      return null;
    }
  }
}
