import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  type WASocket,
} from '@whiskeysockets/baileys';
import * as qrcode from 'qrcode';
import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ChannelType, ChannelStatus } from '../../common/types';
import { ChannelAuthMode } from '@prisma/client';
import type { NormalizedMessage } from '../messaging/message-normalizer.js';

export interface WhatsAppSession {
  id: string;
  businessId: string;
  socket: WASocket | null;
  isConnecting: boolean;
  qrCode: string | null;
  pairedNumber: string | null;
}

// Simple logger adapter to satisfy baileys ILogger interface
class BaileysLoggerAdapter {
  constructor(private readonly nestLogger: Logger) {}

  level = 'debug';
  child(obj: Record<string, unknown>) {
    return this;
  }
  trace(obj: unknown, msg?: string) {
    this.nestLogger.log(msg ?? String(obj));
  }
  debug(obj: unknown, msg?: string) {
    this.nestLogger.log(msg ?? String(obj));
  }
  info(obj: unknown, msg?: string) {
    this.nestLogger.log(msg ?? String(obj));
  }
  warn(obj: unknown, msg?: string) {
    this.nestLogger.warn(msg ?? String(obj));
  }
  error(obj: unknown, msg?: string) {
    this.nestLogger.error(msg ?? String(obj));
  }
}

@Injectable()
export class WhatsAppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly baileysLogger = new BaileysLoggerAdapter(
    new Logger(WhatsAppService.name),
  );
  private readonly sessions = new Map<string, WhatsAppSession>();
  private readonly reconnectTimers = new Map<string, NodeJS.Timeout>();
  private readonly typingByJid = new Map<string, number>(); // key: `${businessId}:${jid}` -> last composing timestamp
  private readonly botSentMessageIds = new Set<string>(); // track bot-sent IDs so owner manual replies trigger 24h takeover
  private static readonly OWNER_TAKEOVER_DURATION_MS = 24 * 60 * 60 * 1000;
  private readonly pendingBatches = new Map<
    string,
    {
      timer: NodeJS.Timeout;
      firstMessageAt: number;
      senderJid: string;
      rawRemoteJid: string;
      businessId: string;
      channelId: string;
      conversationId: string;
      lastNormalized: NormalizedMessage;
      texts: string[];
    }
  >();
  private static readonly DEBOUNCE_QUIET_MS = 2500;
  private static readonly TYPING_RECHECK_MS = 2500;
  private static readonly TYPING_ACTIVE_WINDOW_MS = 8000;
  private static readonly MAX_BATCH_WAIT_MS = 28000;
  private directMessageHandler:
    | ((data: {
        message: NormalizedMessage;
        conversationId: string;
        channelId: string;
        businessId: string;
      }) => Promise<unknown>)
    | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly realtimeGateway: RealtimeGateway,
    @InjectQueue('messaging-queue') private readonly messageQueue: Queue,
  ) {}

  setDirectMessageHandler(
    handler: (data: {
      message: NormalizedMessage;
      conversationId: string;
      channelId: string;
      businessId: string;
    }) => Promise<unknown>,
  ) {
    this.directMessageHandler = handler;
  }

  onModuleInit() {
    this.logger.log('WhatsApp Baileys service initialized');
    void this.restorePairedSessions();
  }

  onModuleDestroy() {
    for (const timer of this.reconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.reconnectTimers.clear();
    for (const batch of this.pendingBatches.values()) {
      clearTimeout(batch.timer);
    }
    this.pendingBatches.clear();
    for (const session of this.sessions.values()) {
      session.socket?.destroy().catch(() => {});
    }
    this.sessions.clear();
  }

  private snapshotAuthFiles(businessId: string): Record<string, string> | null {
    const folder = this.getSessionFolder(businessId);
    if (!fs.existsSync(folder)) return null;
    try {
      const files: Record<string, string> = {};
      let totalBytes = 0;
      for (const name of fs.readdirSync(folder)) {
        if (!name.endsWith('.json')) continue;
        const fullPath = path.join(folder, name);
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        totalBytes += stat.size;
        if (totalBytes > 2 * 1024 * 1024) {
          this.logger.warn(`WhatsApp auth snapshot for ${businessId} exceeded 2MB; skipping extra key files`);
          break;
        }
        files[name] = fs.readFileSync(fullPath, 'utf8');
      }
      return files['creds.json'] ? files : null;
    } catch (error: any) {
      this.logger.warn(`Failed to snapshot WhatsApp auth files for ${businessId}: ${error?.message}`);
      return null;
    }
  }

  private restoreAuthFilesFromDb(businessId: string, files: Record<string, unknown>): boolean {
    if (!files || typeof files !== 'object' || typeof files['creds.json'] !== 'string') {
      return false;
    }
    const folder = this.getSessionFolder(businessId);
    try {
      if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
      }
      for (const [name, content] of Object.entries(files)) {
        if (!name.endsWith('.json') || name.includes('/') || name.includes('\\') || name.includes('..')) continue;
        if (typeof content !== 'string') continue;
        fs.writeFileSync(path.join(folder, name), content, 'utf8');
      }
      return fs.existsSync(path.join(folder, 'creds.json'));
    } catch (error: any) {
      this.logger.warn(`Failed to restore WhatsApp auth files from DB for ${businessId}: ${error?.message}`);
      return false;
    }
  }

  private async restorePairedSessions() {
    let channels: any[] = [];
    try {
      channels = await this.prisma.channel.findMany({
        where: {
          type: ChannelType.WHATSAPP,
          status: { not: ChannelStatus.DISCONNECTED },
        },
      });
    } catch (error: any) {
      this.logger.warn(`Could not query WhatsApp channels to restore: ${error?.message}`);
      return;
    }

    for (const channel of channels) {
      const businessId = channel.businessId;
      const credsPath = path.join(this.getSessionFolder(businessId), 'creds.json');
      try {
        // On ephemeral hosts (e.g. Render Free), disk sessions vanish on redeploy.
        // Restore auth files from TiDB backup if missing on disk.
        if (!fs.existsSync(credsPath)) {
          const savedCreds = (channel.credentials as Record<string, unknown>) || {};
          const restored = this.restoreAuthFilesFromDb(
            businessId,
            savedCreds.authStateFiles as Record<string, unknown>,
          );
          if (restored) {
            this.logger.log(`Restored WhatsApp auth files from database backup for business ${businessId}`);
          } else {
            this.logger.warn(
              `No local session or DB backup found for business ${businessId}; marking WhatsApp DISCONNECTED so UI prompts re-scan.`,
            );
            await this.prisma.channel.update({
              where: { id: channel.id },
              data: { status: ChannelStatus.DISCONNECTED, qrCode: null },
            });
            this.realtimeGateway.emitChannelStatusChange(businessId, {
              ...this.toPublicChannel(channel),
              status: ChannelStatus.DISCONNECTED,
              qrCode: null,
            });
            continue;
          }
        }

        const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
        if (!creds?.me) continue;

        this.logger.log(`Restoring paired WhatsApp session for business ${businessId}`);
        await this.createInstance(
          businessId,
          channel.instanceName || `agency_${businessId.slice(0, 8)}`,
        );
      } catch (error: any) {
        this.logger.warn(
          `Failed to restore WhatsApp session for business ${businessId}: ${error?.message}`,
        );
      }
    }
  }

  private getSessionKey(businessId: string): string {
    return `whatsapp_${businessId}`;
  }

  private getSessionFolder(businessId: string): string {
    return path.join(process.cwd(), 'sessions', businessId);
  }

  private toPublicChannel(channel: any) {
    const { credentials: _credentials, ...safe } = channel;
    return safe;
  }

  /* =========================================================================
   * Connection lifecycle
   * ========================================================================= */

  async createInstance(businessId: string, instanceName: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const subscription = business.subscriptions[0];
    const periodEnd = subscription?.currentPeriodEnd || subscription?.renewalDate;
    if (
      subscription &&
      (['CANCELLED', 'PAST_DUE', 'EXPIRED', 'PAUSED'].includes(subscription.status) ||
        (periodEnd && periodEnd < new Date()))
    ) {
      throw new BadRequestException(
        'An active subscription is required to connect WhatsApp',
      );
    }

    let channel = await this.prisma.channel.findFirst({
      where: { businessId, type: ChannelType.WHATSAPP },
    });
    if (!channel) {
      const maxChannels = subscription?.maxChannels || 2;
      const connectedChannels = await this.prisma.channel.count({
        where: {
          businessId,
          status: { in: [ChannelStatus.CONNECTED, ChannelStatus.QR_READY, 'PENDING'] },
        },
      });
      if (connectedChannels >= maxChannels) {
        throw new BadRequestException(
          `Subscription plan allows max ${maxChannels} connected channels. Please upgrade plan.`,
        );
      }
    }

    const existingSession = this.sessions.get(this.getSessionKey(businessId));
    if (existingSession && existingSession.socket) {
      const status =
        existingSession.socket.status === 'open' ? 'connected' : 'connecting';
      return {
        instanceName,
        status,
        qrCode: existingSession.qrCode,
        pairedNumber: existingSession.pairedNumber,
      };
    }

    // Ensure a Channel row exists for this business (created up-front so the UI
    // has a stable channel id to poll QR/status against).
    if (!channel) {
      channel = await this.prisma.channel.create({
        data: {
          businessId,
          type: ChannelType.WHATSAPP,
          authMode: ChannelAuthMode.BAILEYS,
          name: instanceName,
          status: ChannelStatus.QR_READY,
          instanceName,
          lastSyncAt: new Date(),
        },
      });
      this.realtimeGateway.emitChannelStatusChange(
        businessId,
        this.toPublicChannel(channel),
      );
    }

    const session: WhatsAppSession = {
      id: businessId,
      businessId,
      socket: null,
      isConnecting: true,
      qrCode: null,
      pairedNumber: null,
    };
    this.sessions.set(this.getSessionKey(businessId), session);

    try {
      const { state: authState, saveCreds } = await useMultiFileAuthState(
        this.getSessionFolder(businessId),
      );

      let version: [number, number, number] | undefined;
      try {
        const latest = await fetchLatestBaileysVersion();
        if (latest?.version) {
          version = latest.version;
          this.logger.log(`Using WhatsApp Web protocol version ${version.join('.')}`);
        }
      } catch (verErr: any) {
        this.logger.warn(`Could not fetch latest Baileys version (${verErr?.message}); using default`);
      }

      const socket = makeWASocket({
        ...(version ? { version } : {}),
        browser: Browsers.ubuntu('Chrome'),
        printQRInTerminal: false,
        auth: authState,
        logger: this.baileysLogger,
        syncFullHistory: false,
        connectTimeoutMs: 60_000,
      });

      this.setupSocketEvents(socket, businessId, saveCreds);
      session.socket = socket;
      session.isConnecting = true;

      // `makeWASocket` connects by itself (autoConnect: true). The real pairing
      // QR arrives asynchronously via `connection.update` -> `qr`.
    } catch (error: any) {
      session.isConnecting = false;
      this.logger.error(
        `Failed to start WhatsApp socket for business ${businessId}: ${error?.message}`,
      );
    }

    return {
      instanceName,
      status: 'qr_ready',
      qrCode: null,
      pairedNumber: null,
    };
  }

  private setupSocketEvents(
    socket: WASocket,
    businessId: string,
    saveCreds: () => Promise<void>,
  ) {
    const sessionKey = this.getSessionKey(businessId);
    const session = this.sessions.get(sessionKey);

    socket.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      // --- Real pairing QR (shown on "Link a Device" scan screen) ---
      if (qr) {
        try {
          const qrCode = await qrcode.toDataURL(qr, {
            type: 'png',
            margin: 1,
          });
          session!.qrCode = qrCode;
          session!.isConnecting = true;
          this.logger.log(`WhatsApp pairing QR generated for business ${businessId}`);

          const channel = await this.prisma.channel.findFirst({
            where: { businessId, type: ChannelType.WHATSAPP },
          });
          if (channel) {
            await this.prisma.channel.update({
              where: { id: channel.id },
              data: {
                status: ChannelStatus.QR_READY,
                qrCode: qrCode,
                lastSyncAt: new Date(),
              },
            });
            this.realtimeGateway.emitChannelStatusChange(businessId, {
              ...this.toPublicChannel(channel),
              status: ChannelStatus.QR_READY,
              qrCode,
            });
          }
        } catch (err: any) {
          this.logger.error(
            `Failed to render WhatsApp QR for ${businessId}: ${err?.message}`,
          );
        }
      }

      // --- Socket opened (already paired / pairing completed) ---
      if (connection === 'open') {
        session!.isConnecting = false;
        session!.qrCode = null;
        session!.pairedNumber = socket.authState.creds.me?.id || null;

        const channel = await this.prisma.channel.findFirst({
          where: { businessId, type: ChannelType.WHATSAPP },
        });
        if (channel) {
          const authStateFiles = this.snapshotAuthFiles(businessId);
          await this.prisma.channel.update({
            where: { id: channel.id },
            data: {
              status: ChannelStatus.CONNECTED,
              qrCode: null,
              externalAccountId: socket.authState.creds.me?.id || null,
              connectedAt: new Date(),
              lastSyncAt: new Date(),
              credentials: {
                ...(channel.credentials as Record<string, unknown> || {}),
                pairedNumber: socket.authState.creds.me?.id,
                platform: socket.authState.creds.platform,
                ...(authStateFiles ? { authStateFiles } : {}),
              },
            },
          });
          this.logger.log(`WhatsApp connected for business ${businessId}`);
          this.realtimeGateway.emitChannelStatusChange(businessId, {
            ...this.toPublicChannel(channel),
            status: ChannelStatus.CONNECTED,
            pairedNumber: socket.authState.creds.me?.id,
            externalAccountId: socket.authState.creds.me?.id,
          });
        }
      }

      // --- Connection closed ---
      if (connection === 'close') {
        session!.isConnecting = true;
        const disconnectError = lastDisconnect?.error as
          | { output?: { statusCode?: number } }
          | undefined;
        const statusCode = disconnectError?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        if (shouldReconnect) {
          this.logger.warn(
            `WhatsApp disconnected for business ${businessId}, reconnecting in 5s...`,
          );
          const existingTimer = this.reconnectTimers.get(businessId);
          if (existingTimer) clearTimeout(existingTimer);
          const timer = setTimeout(() => {
            this.reconnectTimers.delete(businessId);
            void this.reconnect(businessId);
          }, 5000);
          this.reconnectTimers.set(businessId, timer);
        } else {
          this.logger.log(
            `WhatsApp logged out for business ${businessId}; clearing auth folder and not auto-reconnecting`,
          );
          try {
            const folder = this.getSessionFolder(businessId);
            if (fs.existsSync(folder)) {
              fs.rmSync(folder, { recursive: true, force: true });
            }
          } catch {
            // ignore cleanup errors
          }
          const channel = await this.prisma.channel.findFirst({
            where: { businessId, type: ChannelType.WHATSAPP },
          });
          if (channel) {
            await this.prisma.channel.update({
              where: { id: channel.id },
              data: {
                status: ChannelStatus.DISCONNECTED,
                qrCode: null,
                externalAccountId: null,
                credentials: null,
              },
            });
            this.realtimeGateway.emitChannelStatusChange(businessId, {
              ...this.toPublicChannel(channel),
              status: ChannelStatus.DISCONNECTED,
            });
          }
        }
      }
    });

    socket.ev.on('creds.update', async () => {
      // Persist credentials to both the on-disk auth state and the database.
      try {
        await saveCreds();
        const channel = await this.prisma.channel.findFirst({
          where: { businessId, type: ChannelType.WHATSAPP },
        });
        if (channel) {
          const authStateFiles = this.snapshotAuthFiles(businessId);
          const existingCreds = (channel.credentials as Record<string, unknown>) || {};
          await this.prisma.channel.update({
            where: { id: channel.id },
            data: {
              credentials: {
                ...existingCreds,
                ...this.sanitizeCredentials(socket.authState.creds),
                ...(authStateFiles ? { authStateFiles } : {}),
              },
              lastSyncAt: new Date(),
            },
          });
        }
      } catch (error: any) {
        this.logger.error(
          `Failed to save WhatsApp credentials for ${businessId}: ${error?.message}`,
        );
      }
    });

    socket.ev.on('messages.upsert', async (event) => {
      try {
        await this.handleIncomingMessage(socket, event, businessId);
      } catch (err: any) {
        this.logger.error(
          `Error handling inbound WhatsApp messages for ${businessId}: ${err?.message}`,
          err?.stack,
        );
      }
    });

    socket.ev.on('messages.update', async (messages) => {
      for (const msg of messages) {
        await this.handleMessageStatusUpdate(msg, businessId);
      }
    });

    socket.ev.on('presence.update', (update) => {
      const jid = update?.id;
      if (!jid || !update?.presences) return;
      const entries = Object.values(update.presences) as Array<{ lastKnownPresence?: string }>;
      const isTyping = entries.some((p) => p?.lastKnownPresence === 'composing');
      const key = `${businessId}:${jid}`;
      if (isTyping) {
        this.typingByJid.set(key, Date.now());
      } else {
        this.typingByJid.delete(key);
      }
    });
  }

  private isContactTyping(businessId: string, jids: string[]): boolean {
    const now = Date.now();
    for (const jid of jids) {
      if (!jid) continue;
      const last = this.typingByJid.get(`${businessId}:${jid}`);
      if (last && now - last < WhatsAppService.TYPING_ACTIVE_WINDOW_MS) {
        return true;
      }
    }
    return false;
  }

  private queueBatchedReply(params: {
    businessId: string;
    channelId: string;
    conversationId: string;
    senderJid: string;
    rawRemoteJid: string;
    normalized: NormalizedMessage;
  }) {
    const key = `${params.businessId}:${params.conversationId}`;
    const existing = this.pendingBatches.get(key);
    const piece = (params.normalized.text || '').trim();

    if (existing) {
      clearTimeout(existing.timer);
      if (piece) existing.texts.push(piece);
      existing.lastNormalized = params.normalized;
      existing.timer = setTimeout(() => {
        void this.tryFlushBatch(key);
      }, WhatsAppService.DEBOUNCE_QUIET_MS);
      this.logger.log(
        `Batched message for conversation ${params.conversationId} (${existing.texts.length} pending)`,
      );
      return;
    }

    const batch = {
      timer: setTimeout(() => {
        void this.tryFlushBatch(key);
      }, WhatsAppService.DEBOUNCE_QUIET_MS),
      firstMessageAt: Date.now(),
      senderJid: params.senderJid,
      rawRemoteJid: params.rawRemoteJid,
      businessId: params.businessId,
      channelId: params.channelId,
      conversationId: params.conversationId,
      lastNormalized: params.normalized,
      texts: piece ? [piece] : [],
    };
    this.pendingBatches.set(key, batch);
  }

  private async tryFlushBatch(key: string) {
    const batch = this.pendingBatches.get(key);
    if (!batch) return;

    const elapsed = Date.now() - batch.firstMessageAt;
    const typing = this.isContactTyping(batch.businessId, [
      batch.senderJid,
      batch.rawRemoteJid,
    ]);

    if (typing && elapsed < WhatsAppService.MAX_BATCH_WAIT_MS) {
      this.logger.log(
        `Customer still typing on conversation ${batch.conversationId}; delaying reply (elapsed=${elapsed}ms)`,
      );
      batch.timer = setTimeout(() => {
        void this.tryFlushBatch(key);
      }, WhatsAppService.TYPING_RECHECK_MS);
      return;
    }

    this.pendingBatches.delete(key);

    const combinedText = batch.texts.join('\n').trim();
    const combinedNormalized: NormalizedMessage = {
      ...batch.lastNormalized,
      text: combinedText || batch.lastNormalized.text,
    };

    const jobData = {
      message: combinedNormalized,
      conversationId: batch.conversationId,
      channelId: batch.channelId,
      businessId: batch.businessId,
    };

    // BullMQ forbids ":" in custom jobId values, so hash it like WebhookController does.
    const jobId = createHash('sha256')
      .update(`baileys:${batch.channelId}:${combinedNormalized.externalId}`)
      .digest('hex');

    this.logger.log(
      `Flushing ${Math.max(1, batch.texts.length)} batched message(s) for conversation ${batch.conversationId} (waited=${elapsed}ms)`,
    );

    try {
      await this.enqueueWithTimeout(jobData, jobId, 2000);
    } catch (queueError: any) {
      this.logger.warn(
        `Could not enqueue inbound WhatsApp message to BullMQ (${queueError?.message}); falling back to direct processing.`,
      );
      if (this.directMessageHandler) {
        this.directMessageHandler(jobData).catch((directError: any) => {
          this.logger.error(
            `Direct WhatsApp auto-reply failed for conversation ${batch.conversationId}: ${directError?.message}`,
          );
        });
      }
    }
  }

  private sanitizeCredentials(creds: any): any {
    // Strip binary fields that Prisma JSON cannot serialize.
    const sanitized: any = { ...creds };
    for (const key of Object.keys(sanitized)) {
      const value = sanitized[key];
      if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
        sanitized[key] = Buffer.from(value).toString('base64');
      } else if (Array.isArray(value)) {
        sanitized[key] = value.map((v) =>
          v instanceof Uint8Array || Buffer.isBuffer(v)
            ? Buffer.from(v).toString('base64')
            : v,
        );
      } else if (value && typeof value === 'object') {
        sanitized[key] = this.sanitizeCredentials(value);
      }
    }
    return sanitized;
  }

  /* =========================================================================
   * Inbound messages -> DB + BullMQ AI pipeline
   * ========================================================================= */

  private parseMessageTimestamp(rawTimestamp: unknown): Date {
    if (rawTimestamp == null) return new Date();
    const numeric =
      typeof rawTimestamp === 'object' &&
      rawTimestamp !== null &&
      typeof (rawTimestamp as { toNumber?: () => number }).toNumber === 'function'
        ? (rawTimestamp as { toNumber: () => number }).toNumber()
        : Number(rawTimestamp);
    if (!Number.isFinite(numeric) || numeric <= 0) return new Date();
    return new Date(numeric < 1e11 ? numeric * 1000 : numeric);
  }

  private unwrapMessageContent(rawMessage: any): any {
    let message = rawMessage;
    for (let depth = 0; depth < 4 && message; depth++) {
      if (message.ephemeralMessage?.message) {
        message = message.ephemeralMessage.message;
      } else if (message.viewOnceMessage?.message) {
        message = message.viewOnceMessage.message;
      } else if (message.viewOnceMessageV2?.message) {
        message = message.viewOnceMessageV2.message;
      } else if (message.documentWithCaptionMessage?.message) {
        message = message.documentWithCaptionMessage.message;
      } else {
        break;
      }
    }
    return message;
  }

  private async handleIncomingMessage(
    socket: WASocket,
    event: any,
    businessId: string,
  ) {
    const count = Array.isArray(event?.messages) ? event.messages.length : 0;
    this.logger.log(
      `WhatsApp messages.upsert received for business ${businessId} (type=${event?.type}, count=${count})`,
    );

    // Only auto-reply to live incoming messages, not historical sync batches.
    if (event?.type && event.type !== 'notify') return;
    if (!Array.isArray(event?.messages)) return;

    for (const msg of event.messages) {
      const rawRemoteJid = String(msg.key?.remoteJid || '');
      const remoteJidAlt = String(msg.key?.remoteJidAlt || '');
      const sender =
        rawRemoteJid.endsWith('@lid') && remoteJidAlt.endsWith('@s.whatsapp.net')
          ? remoteJidAlt
          : rawRemoteJid;
      const isGroup = rawRemoteJid.endsWith('@g.us');
      const phoneNumber = isGroup ? msg.key.participant : sender;

      if (!phoneNumber) continue;

      // Ignore groups and broadcast/status updates (1:1 chats only).
      if (isGroup || rawRemoteJid === 'status@broadcast' || rawRemoteJid.endsWith('@newsletter')) continue;

      // If `fromMe` is true and this ID was NOT sent by our bot, the business owner
      // personally replied from their phone -> auto-pause AI for 24 hours on this chat.
      if (msg.key?.fromMe) {
        const externalId = msg.key.id;
        if (externalId && this.botSentMessageIds.has(externalId)) {
          this.botSentMessageIds.delete(externalId);
          continue;
        }
        await this.handleOwnerManualReply(businessId, phoneNumber, rawRemoteJid, msg);
        continue;
      }

      const message = this.unwrapMessageContent(msg.message);
      if (!message) continue;

      if (msg.key.id) {
        const duplicate = await this.prisma.message.findFirst({
          where: { businessId, externalMessageId: msg.key.id },
          select: { id: true },
        });
        if (duplicate) continue;
      }

      let text = '';
      let mediaUrl: string | null = null;
      let mediaType: string | null = null;
      let mediaMimeType: string | null = null;
      let mediaFileName: string | null = null;
      let imageBase64: string | undefined;
      let contentType = 'TEXT';

      if (message.conversation) {
        contentType = 'TEXT';
        text = message.conversation;
      } else if (message.extendedTextMessage?.text) {
        contentType = 'TEXT';
        text = message.extendedTextMessage.text;
      } else if (message.reactionMessage) {
        const emoji = String(message.reactionMessage.text || '').trim();
        if (!emoji) continue; // Ignore reaction removals
        contentType = 'TEXT';
        text = `[Customer reacted with ${emoji}]`;
      } else if (message.stickerMessage) {
        contentType = 'IMAGE';
        mediaType = 'image';
        mediaMimeType = message.stickerMessage.mimetype || 'image/webp';
        text = '[Customer sent a sticker]';
        try {
          const downloaded = await this.downloadAndStoreMedia(socket, msg, businessId, mediaMimeType);
          mediaUrl = downloaded.url;
          imageBase64 = downloaded.base64;
        } catch (err: any) {
          this.logger.warn(`Failed to download sticker: ${err?.message}`);
        }
      } else if (message.imageMessage) {
        contentType = 'IMAGE';
        mediaType = 'image';
        mediaMimeType = message.imageMessage.mimetype || 'image/jpeg';
        text = String(message.imageMessage.caption || '').trim();
        try {
          const downloaded = await this.downloadAndStoreMedia(socket, msg, businessId, mediaMimeType);
          mediaUrl = downloaded.url;
          imageBase64 = downloaded.base64;
        } catch (err: any) {
          this.logger.error(`Failed to download image: ${err?.message}`);
        }
      } else if (message.videoMessage) {
        contentType = 'VIDEO';
        mediaType = 'video';
        mediaMimeType = message.videoMessage.mimetype || 'video/mp4';
        text = String(message.videoMessage.caption || '').trim();
        try {
          const downloaded = await this.downloadAndStoreMedia(socket, msg, businessId, mediaMimeType);
          mediaUrl = downloaded.url;
        } catch (err: any) {
          this.logger.error(`Failed to download video: ${err?.message}`);
        }
      } else if (message.audioMessage) {
        contentType = 'AUDIO';
        mediaType = 'audio';
        mediaMimeType = message.audioMessage.mimetype || 'audio/ogg';
        try {
          const downloaded = await this.downloadAndStoreMedia(socket, msg, businessId, mediaMimeType);
          mediaUrl = downloaded.url;
        } catch (err: any) {
          this.logger.error(`Failed to download audio: ${err?.message}`);
        }
      } else if (message.documentMessage) {
        contentType = 'DOCUMENT';
        mediaType = 'document';
        mediaMimeType = message.documentMessage.mimetype || 'application/pdf';
        mediaFileName = String(message.documentMessage.fileName || message.documentMessage.title || 'document.pdf');
        text = String(message.documentMessage.caption || message.documentMessage.title || '').trim();
        try {
          const downloaded = await this.downloadAndStoreMedia(socket, msg, businessId, mediaMimeType, mediaFileName);
          mediaUrl = downloaded.url;
        } catch (err: any) {
          this.logger.error(`Failed to download document: ${err?.message}`);
        }
      } else if (message.locationMessage) {
        contentType = 'LOCATION';
        const loc = message.locationMessage;
        const label = [loc.name, loc.address].filter(Boolean).join(', ');
        text = label
          ? `Shared location: ${label} (${loc.degreesLatitude}, ${loc.degreesLongitude})`
          : `Shared location: (${loc.degreesLatitude}, ${loc.degreesLongitude})`;
      } else if (message.contactMessage) {
        contentType = 'TEXT';
        text = `[Shared contact: ${message.contactMessage.displayName || 'Contact'}]`;
      } else if (message.buttonsResponseMessage) {
        contentType = 'INTERACTIVE';
        text = String(
          message.buttonsResponseMessage.selectedDisplayText ||
            message.buttonsResponseMessage.selectedButtonId ||
            '',
        ).trim();
      } else if (message.listResponseMessage) {
        contentType = 'INTERACTIVE';
        text = String(
          message.listResponseMessage.title ||
            message.listResponseMessage.singleSelectReply?.selectedRowId ||
            '',
        ).trim();
      } else if (!text && !mediaUrl) {
        this.logger.log(`Ignoring unsupported WhatsApp message payload keys: ${Object.keys(message).join(', ')}`);
        continue;
      }

      // Find or create channel
      let channel = await this.prisma.channel.findFirst({
        where: { businessId, type: ChannelType.WHATSAPP },
      });
      if (!channel) {
        channel = await this.prisma.channel.create({
          data: {
            businessId,
            type: ChannelType.WHATSAPP,
            authMode: ChannelAuthMode.BAILEYS,
            name: `WhatsApp ${phoneNumber}`,
            instanceName: socket.authState.creds.me?.id || phoneNumber,
            status: ChannelStatus.CONNECTED,
            externalAccountId: socket.authState.creds.me?.id || null,
            credentials: this.sanitizeCredentials(socket.authState.creds),
            lastSyncAt: new Date(),
          },
        });
      }

      // Find or create contact
      const cleanPhone = phoneNumber.replace('@s.whatsapp.net', '');
      let contact = await this.prisma.contact.findFirst({
        where: { businessId, externalId: phoneNumber },
      });
      if (!contact) {
        contact = await this.prisma.contact.create({
          data: {
            businessId,
            externalId: phoneNumber,
            platformId: phoneNumber,
            platform: ChannelType.WHATSAPP,
            name: cleanPhone,
            phone: cleanPhone,
          },
        });
      }

      // Find or create conversation
      let conversation = await this.prisma.conversation.findFirst({
        where: { businessId, channelId: channel.id, contactId: contact.id },
      });
      const messageTs = this.parseMessageTimestamp(msg.messageTimestamp);
      if (!conversation) {
        conversation = await this.prisma.conversation.create({
          data: {
            businessId,
            channelId: channel.id,
            contactId: contact.id,
            platform: ChannelType.WHATSAPP,
            status: 'OPEN',
            lastMessageAt: messageTs,
            unreadCount: 1,
          },
        });
      } else {
        await this.prisma.conversation.update({
          where: { id: conversation.id },
          data: {
            lastMessageAt: messageTs,
            unreadCount: { increment: 1 },
          },
        });
      }

      // Save inbound message
      const savedMessage = await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          businessId,
          externalMessageId: msg.key.id || null,
          senderType: 'CONTACT',
          content: text || `[${contentType}]`,
          mediaUrl,
          mediaType: mediaType || null,
          direction: 'INBOUND',
          status: 'DELIVERED',
          createdAt: messageTs,
          metadata: {
            source: 'baileys',
            isGroup,
            timestamp: msg.messageTimestamp,
          } as any,
        },
      });

      // Emit realtime events to the dashboard so both new chats and new messages show immediately
      this.realtimeGateway.emitConversationUpdated(businessId, {
        ...conversation,
        lastMessageAt: messageTs,
        contact,
        channel: {
          id: channel.id,
          name: channel.name,
          type: channel.type,
          status: channel.status,
        },
        messages: [savedMessage],
      });
      this.realtimeGateway.emitNewMessage(businessId, conversation.id, {
        id: savedMessage.id,
        conversationId: conversation.id,
        content: savedMessage.content,
        senderType: 'CONTACT',
        senderExternalId: phoneNumber,
        timestamp: savedMessage.createdAt,
        mediaUrl,
        mediaType,
        direction: 'INBOUND',
      });

      this.logger.log(
        `Saved inbound WhatsApp message ${savedMessage.id} (conversation=${conversation.id}, from=${phoneNumber}, type=${contentType})`,
      );

      // Enqueue into the BullMQ AI pipeline (same path Evolution webhook uses)
      // so the customer gets an AI reply and images get analyzed.
      const normalized: NormalizedMessage = {
        id: `wa_${msg.key.id || Date.now()}`,
        externalId: msg.key.id || `wa_${Date.now()}`,
        businessId,
        channelId: channel.id,
        channelType: 'WHATSAPP',
        senderExternalId: phoneNumber,
        senderName: msg.pushName || undefined,
        recipientExternalId: socket.authState.creds.me?.id || 'business',
        direction: 'INBOUND',
        contentType: contentType as NormalizedMessage['contentType'],
        text: text.trim() || undefined,
        media: mediaUrl || imageBase64
          ? {
              url: mediaUrl || undefined,
              base64: imageBase64,
              fileName: mediaFileName || undefined,
              mimeType:
                mediaMimeType ||
                (mediaType === 'image'
                  ? 'image/jpeg'
                  : mediaType === 'video'
                    ? 'video/mp4'
                    : mediaType === 'audio'
                      ? 'audio/ogg'
                      : 'application/octet-stream'),
            }
          : undefined,
        isFromMe: false,
        timestamp: messageTs,
        rawPayload: {
          source: 'baileys',
          event: 'messages.upsert',
          externalId: msg.key.id,
          contentType,
        },
      };

      // Batch rapid messages & respect typing indicator before dispatching ONE combined AI reply.
      this.queueBatchedReply({
        businessId,
        channelId: channel.id,
        conversationId: conversation.id,
        senderJid: phoneNumber,
        rawRemoteJid,
        normalized,
      });
    }
  }

  private trackBotSentMessageId(messageId?: string | null) {
    if (!messageId) return;
    if (this.botSentMessageIds.size > 2000) {
      this.botSentMessageIds.clear();
    }
    this.botSentMessageIds.add(messageId);
  }

  private async handleOwnerManualReply(
    businessId: string,
    phoneNumber: string,
    rawRemoteJid: string,
    msg: any,
  ) {
    try {
      const candidates = Array.from(new Set([phoneNumber, rawRemoteJid].filter(Boolean)));
      const contact = await this.prisma.contact.findFirst({
        where: { businessId, externalId: { in: candidates } },
      });
      if (!contact) return;

      const conversation = await this.prisma.conversation.findFirst({
        where: { businessId, contactId: contact.id },
        include: { contact: true, channel: true },
      });
      if (!conversation) return;

      // Cancel any queued/debounced AI reply for this conversation immediately.
      const batchKey = `${businessId}:${conversation.id}`;
      const pendingBatch = this.pendingBatches.get(batchKey);
      if (pendingBatch) {
        clearTimeout(pendingBatch.timer);
        this.pendingBatches.delete(batchKey);
      }

      const now = new Date();
      const takeoverUntil = new Date(
        now.getTime() + WhatsAppService.OWNER_TAKEOVER_DURATION_MS,
      );
      const existingMeta = (conversation.metadata as Record<string, unknown>) || {};

      const updated = await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          humanTakeover: true,
          status: 'TAKEN_OVER',
          humanTakeoverAt: now,
          lastMessageAt: now,
          metadata: {
            ...existingMeta,
            handoffReason: 'Owner replied directly on WhatsApp (auto-paused 24h)',
            ownerTakeoverUntil: takeoverUntil.toISOString(),
          } as any,
        },
        include: {
          contact: true,
          channel: {
            select: { id: true, name: true, type: true, status: true },
          },
        },
      });

      this.logger.log(
        `Owner replied manually on WhatsApp for conversation ${conversation.id}; AI paused until ${takeoverUntil.toISOString()}`,
      );

      this.realtimeGateway.emitConversationUpdated(businessId, updated);
      this.realtimeGateway.emitHumanTakeoverAlert(businessId, {
        conversationId: conversation.id,
        action: 'takeover',
        reason: 'Owner replied directly on WhatsApp (auto-paused for 24h)',
        ownerTakeoverUntil: takeoverUntil.toISOString(),
        customerName: contact.name,
      });

      // Optionally record the owner's text in the chat transcript if not already stored.
      const unwrapped = this.unwrapMessageContent(msg.message);
      const ownerText =
        unwrapped?.conversation || unwrapped?.extendedTextMessage?.text || '';
      if (ownerText && msg.key?.id) {
        const exists = await this.prisma.message.findFirst({
          where: { businessId, externalMessageId: msg.key.id },
          select: { id: true },
        });
        if (!exists) {
          const saved = await this.prisma.message.create({
            data: {
              conversationId: conversation.id,
              businessId,
              externalMessageId: msg.key.id,
              senderType: 'USER',
              direction: 'OUTBOUND',
              status: 'SENT',
              content: ownerText,
              createdAt: this.parseMessageTimestamp(msg.messageTimestamp),
              metadata: { source: 'owner_whatsapp' } as any,
            },
          });
          this.realtimeGateway.emitNewMessage(businessId, conversation.id, saved);
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `Failed to auto-switch conversation to 24h human takeover after owner reply: ${err?.message}`,
      );
    }
  }

  private async enqueueWithTimeout(
    jobData: {
      message: NormalizedMessage;
      conversationId: string;
      channelId: string;
      businessId: string;
    },
    jobId: string,
    timeoutMs: number,
  ) {
    // BullMQ queues buffer commands indefinitely when Redis is offline unless we fail fast.
    const readyPromise = this.messageQueue.waitUntilReady();
    readyPromise.catch(() => {});
    let readyTimeout: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        readyPromise,
        new Promise<never>((_, reject) => {
          readyTimeout = setTimeout(
            () => reject(new Error(`BullMQ Redis backend not ready after ${timeoutMs}ms`)),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (readyTimeout) clearTimeout(readyTimeout);
    }

    const addPromise = this.messageQueue.add('process-inbound-whatsapp', jobData, {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: true,
    });
    addPromise.catch(() => {});
    let addTimeout: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        addPromise,
        new Promise<never>((_, reject) => {
          addTimeout = setTimeout(
            () => reject(new Error(`BullMQ enqueue timed out after ${timeoutMs}ms (Redis unavailable?)`)),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (addTimeout) clearTimeout(addTimeout);
    }
  }

  private async handleMessageStatusUpdate(msg: any, businessId: string) {
    const externalId = msg.key.id;
    if (!externalId) return;

    const message = await this.prisma.message.findFirst({
      where: { businessId, externalMessageId: externalId },
    });
    if (!message) return;

    const status =
      msg.status === 'read' ? 'READ' : msg.status === 'delivered' ? 'DELIVERED' : message.status;
    await this.prisma.message.update({
      where: { id: message.id },
      data: { status },
    });
  }

  private async downloadAndStoreMedia(
    socket: WASocket,
    waMessage: any,
    businessId: string,
    mimeType?: string,
    originalFileName?: string,
  ): Promise<{ url: string; base64?: string }> {
    // `waMessage` is the full WAMessage (key + message) that baileys expects.
    const buffer = await socket.downloadMediaMessage(waMessage, 'buffer', {});
    const mime = (mimeType || '').split(';')[0]!.trim().toLowerCase();
    const extByMime: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'video/mp4': '.mp4',
      'audio/ogg': '.ogg',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
      'application/pdf': '.pdf',
      'text/plain': '.txt',
      'text/csv': '.csv',
    };
    const safeOrigExt = originalFileName ? path.extname(originalFileName).replace(/[^a-zA-Z0-9.]/g, '') : '';
    const ext = extByMime[mime] || safeOrigExt || '';
    const fileName = `whatsapp_${businessId}_${Date.now()}${ext}`;
    const uploadDir = path.join(
      process.cwd(),
      'uploads',
      'whatsapp',
      businessId,
    );
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const filePath = path.join(uploadDir, fileName);
    fs.writeFileSync(filePath, buffer);
    const shouldIncludeBase64 =
      mime.startsWith('image/') && buffer.length <= 10 * 1024 * 1024;
    return {
      url: `/uploads/whatsapp/${businessId}/${fileName}`,
      base64: shouldIncludeBase64 ? buffer.toString('base64') : undefined,
    };
  }

  /* =========================================================================
   * Outbound messages
   * ========================================================================= */

  getPairedPhoneDigits(businessId: string): string | null {
    const session = this.sessions.get(this.getSessionKey(businessId));
    const raw = session?.pairedNumber || session?.socket?.authState?.creds?.me?.id;
    if (!raw) return null;
    const base = raw.split('@')[0]?.split(':')[0] || '';
    const digits = base.replace(/\D/g, '');
    return digits || null;
  }

  isConnected(businessId: string): boolean {
    const session = this.sessions.get(this.getSessionKey(businessId));
    return session?.socket?.status === 'open';
  }

  async getMasterBusinessId(): Promise<string | null> {
    const configuredId = this.configService.get<string>('MASTER_NOTIFICATION_BUSINESS_ID')?.trim();
    if (configuredId) return configuredId;

    const targetName = (
      this.configService.get<string>('MASTER_NOTIFICATION_BUSINESS_NAME') || 'ASAYLESTECH'
    )
      .trim()
      .toLowerCase();

    const businesses = await this.prisma.business.findMany({
      select: { id: true, name: true, slug: true },
    });
    const exact = businesses.find(
      (b) =>
        b.name.trim().toLowerCase() === targetName ||
        b.slug.trim().toLowerCase() === targetName,
    );
    if (exact) return exact.id;

    const partial = businesses.find((b) =>
      b.name.trim().toLowerCase().includes(targetName),
    );
    return partial?.id || null;
  }

  /**
   * Sends an owner notification WhatsApp message from the master ASAYLESTECH
   * Baileys session when connected; falls back to the client business's own
   * connected WhatsApp session otherwise.
   */
  async sendWithMasterFallback(
    clientBusinessId: string,
    targetNumber: string,
    text: string,
  ): Promise<{
    success: boolean;
    messageId?: string;
    usedSender: 'ASAYLESTECH' | 'BUSINESS_FALLBACK';
    senderBusinessId: string;
    timestamp: Date;
  }> {
    const masterBusinessId = await this.getMasterBusinessId();
    const senderBusinessId =
      masterBusinessId && this.isConnected(masterBusinessId)
        ? masterBusinessId
        : this.isConnected(clientBusinessId)
          ? clientBusinessId
          : null;

    if (!senderBusinessId) {
      throw new ServiceUnavailableException(
        'Neither ASAYLESTECH master WhatsApp nor the client business WhatsApp is connected.',
      );
    }

    const usedSender: 'ASAYLESTECH' | 'BUSINESS_FALLBACK' =
      masterBusinessId && senderBusinessId === masterBusinessId
        ? 'ASAYLESTECH'
        : 'BUSINESS_FALLBACK';

    const cleanTargetDigits = targetNumber.replace(/\D/g, '');
    const senderDigits = this.getPairedPhoneDigits(senderBusinessId);
    const isSelfSend = Boolean(senderDigits && cleanTargetDigits === senderDigits);

    if (isSelfSend) {
      const session = this.sessions.get(this.getSessionKey(senderBusinessId));
      const rawLid = (session?.socket?.authState?.creds?.me as any)?.lid as string | undefined;
      const normalizedPnJid = `${senderDigits}@s.whatsapp.net`;
      const selfTargets = Array.from(
        new Set([normalizedPnJid, rawLid ? rawLid.replace(/:\d+(?=@)/, '') : ''].filter(Boolean)),
      );
      this.logger.log(
        `Self-send owner alert detected (${senderDigits}); sending to JID: ${selfTargets[0]}`,
      );
      let lastErr: unknown;
      for (const jid of selfTargets) {
        try {
          const result = await this.sendText(senderBusinessId, jid, text);
          return { ...result, usedSender, senderBusinessId };
        } catch (err) {
          lastErr = err;
          this.logger.warn(`Self-send to ${jid} failed: ${(err as Error)?.message}`);
        }
      }
      throw lastErr;
    }

    const result = await this.sendText(senderBusinessId, targetNumber, text);
    return {
      ...result,
      usedSender,
      senderBusinessId,
    };
  }

  async sendPresence(
    businessId: string,
    number: string,
    presence: 'composing' | 'paused',
  ) {
    try {
      const session = this.sessions.get(this.getSessionKey(businessId));
      if (!session?.socket || session.socket.status !== 'open') return;
      const cleanNumber = number.includes('@') ? number : `${number}@s.whatsapp.net`;
      await session.socket.sendPresenceUpdate(presence, cleanNumber);
    } catch {
      // Non-critical visual indicator
    }
  }

  async sendText(businessId: string, number: string, text: string) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (!session?.socket || session.socket.status !== 'open') {
      throw new ServiceUnavailableException(
        'WhatsApp is not connected. Please scan the QR code first.',
      );
    }

    const cleanNumber = number.includes('@') ? number : `${number}@s.whatsapp.net`;
    const result = await session.socket.sendMessage(cleanNumber, { text });
    this.trackBotSentMessageId(result?.key?.id);
    this.logger.log(
      `Sent WhatsApp text to ${cleanNumber} (business=${businessId}, messageId=${result?.key?.id || 'n/a'}, length=${text.length})`,
    );
    return { success: true, messageId: result?.key?.id, timestamp: new Date() };
  }

  private normalizeDirectMediaUrl(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    // Google Drive share links -> direct download
    const gdriveFileMatch = trimmed.match(
      /^https?:\/\/drive\.google\.com\/file\/d\/([^/?#]+)/i,
    );
    if (gdriveFileMatch?.[1]) {
      return `https://drive.google.com/uc?export=download&id=${gdriveFileMatch[1]}`;
    }
    const gdriveOpenMatch = trimmed.match(
      /^https?:\/\/drive\.google\.com\/open\?.*?[&?]id=([^&#]+)/i,
    );
    if (gdriveOpenMatch?.[1]) {
      return `https://drive.google.com/uc?export=download&id=${gdriveOpenMatch[1]}`;
    }
    // Dropbox share links -> direct download
    if (/^https?:\/\/(www\.)?dropbox\.com\//i.test(trimmed)) {
      if (trimmed.includes('dl=0')) return trimmed.replace('dl=0', 'dl=1');
      if (!trimmed.includes('dl=1')) {
        return `${trimmed}${trimmed.includes('?') ? '&' : '?'}dl=1`;
      }
    }
    return trimmed;
  }

  private detectMimeFromBuffer(buffer: Buffer, fallbackMime: string): string {
    if (buffer.length >= 4) {
      if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return 'image/jpeg';
      }
      if (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      ) {
        return 'image/png';
      }
      if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
        return 'image/gif';
      }
      if (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      ) {
        return 'image/webp';
      }
      if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
        return 'application/pdf';
      }
    }
    return fallbackMime;
  }

  private async downloadDirectMediaBuffer(
    rawUrl: string,
    expectedKind: 'image' | 'document',
  ): Promise<{ buffer: Buffer; mimetype: string }> {
    const normalizedUrl = this.normalizeDirectMediaUrl(rawUrl);
    const fetchOnce = async (url: string) =>
      fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BisbBot/1.0)',
        },
        signal: AbortSignal.timeout(15_000),
      });

    let response = await fetchOnce(normalizedUrl);
    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Could not download media (HTTP ${response.status}) from ${normalizedUrl}`,
      );
    }

    let contentType = (response.headers.get('content-type') || '')
      .split(';')[0]!
      .trim()
      .toLowerCase();
    let buffer = Buffer.from(await response.arrayBuffer());
    let head = buffer.subarray(0, 128).toString('utf8').trimStart().toLowerCase();

    // Handle Google Drive virus-scan / confirmation HTML interstitial automatically.
    if (
      normalizedUrl.includes('drive.google.com') &&
      (contentType.includes('text/html') || head.startsWith('<!doctype html') || head.startsWith('<html'))
    ) {
      const html = buffer.toString('utf8');
      const idMatch = normalizedUrl.match(/[?&]id=([^&#]+)/i);
      const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
      if (idMatch?.[1]) {
        const confirmUrl = uuidMatch?.[1]
          ? `https://drive.usercontent.google.com/download?id=${idMatch[1]}&export=download&confirm=t&uuid=${uuidMatch[1]}`
          : `https://drive.usercontent.google.com/download?id=${idMatch[1]}&export=download&confirm=t`;
        response = await fetchOnce(confirmUrl);
        if (response.ok) {
          contentType = (response.headers.get('content-type') || '')
            .split(';')[0]!
            .trim()
            .toLowerCase();
          buffer = Buffer.from(await response.arrayBuffer());
          head = buffer.subarray(0, 128).toString('utf8').trimStart().toLowerCase();
        }
      }
    }

    if (buffer.length === 0) {
      throw new BadRequestException(`Downloaded media file is empty (${normalizedUrl}).`);
    }
    if (buffer.length > 20 * 1024 * 1024) {
      throw new BadRequestException('Media file exceeds the 20 MB WhatsApp limit.');
    }

    if (
      contentType.includes('text/html') ||
      head.startsWith('<!doctype html') ||
      head.startsWith('<html')
    ) {
      throw new BadRequestException(
        `URL returned an HTML webpage instead of a direct ${expectedKind} file (${normalizedUrl}). Make sure the link is a public direct-download URL.`,
      );
    }

    const fallbackMime =
      contentType && contentType !== 'application/octet-stream'
        ? contentType
        : expectedKind === 'image'
          ? 'image/jpeg'
          : 'application/pdf';
    const mimetype = this.detectMimeFromBuffer(buffer, fallbackMime);

    if (expectedKind === 'image' && !mimetype.startsWith('image/')) {
      throw new BadRequestException(
        `URL did not return a valid image (detected ${mimetype}).`,
      );
    }

    return { buffer, mimetype };
  }

  async sendMedia(
    businessId: string,
    number: string,
    mediaUrl: string,
    caption?: string,
  ) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (!session?.socket || session.socket.status !== 'open') {
      throw new ServiceUnavailableException(
        'WhatsApp is not connected. Please scan the QR code first.',
      );
    }

    const cleanNumber = number.includes('@') ? number : `${number}@s.whatsapp.net`;
    const lowerUrl = mediaUrl.toLowerCase().split('?')[0] || '';
    const isPdfOrDoc =
      lowerUrl.endsWith('.pdf') ||
      lowerUrl.endsWith('.doc') ||
      lowerUrl.endsWith('.docx') ||
      lowerUrl.endsWith('.xls') ||
      lowerUrl.endsWith('.xlsx') ||
      lowerUrl.endsWith('.ppt') ||
      lowerUrl.endsWith('.pptx') ||
      lowerUrl.endsWith('.txt') ||
      lowerUrl.endsWith('.csv');

    if (isPdfOrDoc) {
      const fileName = path.basename(lowerUrl || 'document.pdf');
      const mimetype = lowerUrl.endsWith('.pdf')
        ? 'application/pdf'
        : 'application/octet-stream';
      return this.sendDocument(businessId, cleanNumber, {
        documentUrl: mediaUrl,
        fileName,
        mimetype,
        caption,
      });
    }

    const { buffer, mimetype } = await this.downloadDirectMediaBuffer(mediaUrl, 'image');
    const whatsappInlineImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    if (!whatsappInlineImageMimes.has(mimetype)) {
      const ext = mimetype.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'bin';
      const baseName = path.basename(lowerUrl || `image.${ext}`);
      const fileName = path.extname(baseName) ? baseName : `${baseName}.${ext}`;
      this.logger.warn(
        `Image MIME "${mimetype}" is not supported as an inline WhatsApp photo bubble; sending "${fileName}" as document instead (use .jpg or .png for inline preview).`,
      );
      const docResult = await session.socket.sendMessage(cleanNumber, {
        document: buffer,
        mimetype,
        fileName,
        caption,
      });
      this.trackBotSentMessageId(docResult?.key?.id);
      return { success: true, messageId: docResult?.key?.id, mimetype, sentAs: 'document', timestamp: new Date() };
    }
    const result = await session.socket.sendMessage(cleanNumber, {
      image: buffer,
      mimetype,
      caption,
    });
    this.trackBotSentMessageId(result?.key?.id);
    this.logger.log(
      `Sent WhatsApp image (${mimetype}, ${buffer.length} bytes) to ${cleanNumber} (business=${businessId}, messageId=${result?.key?.id || 'n/a'})`,
    );
    return { success: true, messageId: result?.key?.id, mimetype, timestamp: new Date() };
  }

  async sendDocument(
    businessId: string,
    number: string,
    options: {
      documentUrl?: string;
      documentBase64?: string;
      fileName?: string;
      mimetype?: string;
      caption?: string;
    },
  ) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (!session?.socket || session.socket.status !== 'open') {
      throw new ServiceUnavailableException(
        'WhatsApp is not connected. Please scan the QR code first.',
      );
    }

    const cleanNumber = number.includes('@') ? number : `${number}@s.whatsapp.net`;
    const fileName = (options.fileName || 'document.pdf').trim();
    let mimetype = (options.mimetype || 'application/pdf').trim();

    let documentPayload: Buffer;
    if (options.documentBase64) {
      const cleaned = options.documentBase64.includes(',')
        ? options.documentBase64.split(',').pop() || ''
        : options.documentBase64;
      documentPayload = Buffer.from(cleaned, 'base64');
      mimetype = this.detectMimeFromBuffer(documentPayload, mimetype);
    } else if (options.documentUrl) {
      const downloaded = await this.downloadDirectMediaBuffer(
        options.documentUrl,
        'document',
      );
      documentPayload = downloaded.buffer;
      mimetype = downloaded.mimetype;
    } else {
      throw new BadRequestException('Either documentUrl or documentBase64 is required');
    }

    const result = await session.socket.sendMessage(cleanNumber, {
      document: documentPayload,
      mimetype,
      fileName,
      caption: options.caption,
    });
    this.trackBotSentMessageId(result?.key?.id);
    this.logger.log(
      `Sent WhatsApp document "${fileName}" (${mimetype}, ${documentPayload.length} bytes) to ${cleanNumber} (business=${businessId}, messageId=${result?.key?.id || 'n/a'})`,
    );
    return { success: true, messageId: result?.key?.id, fileName, mimetype, timestamp: new Date() };
  }

  async sendImageBuffer(
    businessId: string,
    number: string,
    buffer: Buffer,
    caption?: string,
    mimetype = 'image/png',
  ) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (!session?.socket || session.socket.status !== 'open') {
      throw new ServiceUnavailableException(
        'WhatsApp is not connected. Please scan the QR code first.',
      );
    }
    const cleanNumber = number.includes('@') ? number : `${number}@s.whatsapp.net`;
    const result = await session.socket.sendMessage(cleanNumber, {
      image: buffer,
      mimetype,
      caption,
    });
    this.trackBotSentMessageId(result?.key?.id);
    return { success: true, messageId: result?.key?.id, timestamp: new Date() };
  }

  async sendDocumentBuffer(
    businessId: string,
    number: string,
    buffer: Buffer,
    fileName: string,
    caption?: string,
    mimetype = 'application/pdf',
  ) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (!session?.socket || session.socket.status !== 'open') {
      throw new ServiceUnavailableException(
        'WhatsApp is not connected. Please scan the QR code first.',
      );
    }
    const cleanNumber = number.includes('@') ? number : `${number}@s.whatsapp.net`;
    const result = await session.socket.sendMessage(cleanNumber, {
      document: buffer,
      mimetype,
      fileName,
      caption,
    });
    this.trackBotSentMessageId(result?.key?.id);
    return { success: true, messageId: result?.key?.id, fileName, timestamp: new Date() };
  }

  async requestPairingCode(businessId: string, phoneNumber: string) {
    let digits = phoneNumber.replace(/\D/g, '');
    if (digits.length === 10) {
      digits = `91${digits}`;
    }
    if (digits.length < 10 || digits.length > 15) {
      throw new BadRequestException(
        'Invalid phone number. Include country code (e.g. 919876543210)',
      );
    }

    let session = this.sessions.get(this.getSessionKey(businessId));
    let createdFresh = false;
    if (!session?.socket || session.socket.status === 'closed') {
      await this.createInstance(businessId, 'WhatsApp Business');
      session = this.sessions.get(this.getSessionKey(businessId));
      createdFresh = true;
    }
    if (!session?.socket) {
      throw new ServiceUnavailableException(
        'WhatsApp socket could not be started. Try again.',
      );
    }

    // Wait briefly so the WebSocket completes initial handshake before requesting link code.
    if (createdFresh) {
      await new Promise((r) => setTimeout(r, 2500));
    }

    try {
      // Baileys expects digits only (NO "@s.whatsapp.net" suffix).
      const pairingCode = await session.socket.requestPairingCode(digits);
      this.logger.log(`Generated WhatsApp pairing code for business ${businessId} (+${digits})`);
      return { pairingCode, phone: `+${digits}` };
    } catch (error: any) {
      this.logger.error(
        `Failed to generate WhatsApp pairing code for ${businessId}: ${error?.message || error}`,
      );
      throw new ServiceUnavailableException(
        error?.message || 'Could not generate WhatsApp pairing code. Wait a moment and try again.',
      );
    }
  }

  /* =========================================================================
   * Query helpers used by the controller / UI
   * ========================================================================= */

  async getQRCode(businessId: string) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (!session) {
      return { qrCode: null, status: 'disconnected', pairedNumber: null };
    }

    return {
      qrCode: session.qrCode,
      status:
        session.socket?.status === 'open'
          ? 'connected'
          : session.isConnecting
            ? 'connecting'
            : 'disconnected',
      pairedNumber: session.pairedNumber,
    };
  }

  async reconnect(businessId: string) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (session?.socket && session.socket.status !== 'closed') {
      session.socket.destroy().catch(() => {});
    }
    this.sessions.delete(this.getSessionKey(businessId));

    const channel = await this.prisma.channel.findFirst({
      where: { businessId, type: ChannelType.WHATSAPP },
    });
    if (!channel) {
      throw new NotFoundException('WhatsApp channel not found');
    }

    this.logger.log(`Reconnecting WhatsApp for business ${businessId}`);
    return this.createInstance(businessId, channel.instanceName || `agency_${businessId.slice(0, 8)}`);
  }

  async disconnect(businessId: string) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    if (session?.socket) {
      await session.socket.destroy().catch(() => {});
      session.socket = null;
      session.isConnecting = false;
      session.qrCode = null;
      session.pairedNumber = null;
    }
    this.sessions.delete(this.getSessionKey(businessId));
    try {
      const folder = this.getSessionFolder(businessId);
      if (fs.existsSync(folder)) {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup errors
    }

    const channel = await this.prisma.channel.findFirst({
      where: { businessId, type: ChannelType.WHATSAPP },
    });
    if (channel) {
      await this.prisma.channel.update({
        where: { id: channel.id },
        data: {
          status: ChannelStatus.DISCONNECTED,
          qrCode: null,
          externalAccountId: null,
          credentials: null,
        },
      });
      this.realtimeGateway.emitChannelStatusChange(businessId, {
        ...this.toPublicChannel(channel),
        status: ChannelStatus.DISCONNECTED,
      });
    }
  }

  async getStatus(businessId: string) {
    const session = this.sessions.get(this.getSessionKey(businessId));
    const channel = await this.prisma.channel.findFirst({
      where: { businessId, type: ChannelType.WHATSAPP },
    });

    const isOpen = session?.socket?.status === 'open';
    return {
      connected: isOpen,
      pairedNumber: isOpen
        ? session?.pairedNumber || channel?.externalAccountId || null
        : channel?.externalAccountId || null,
      status: isOpen
        ? 'connected'
        : session?.isConnecting
          ? 'connecting'
          : 'disconnected',
      qrCode: session?.qrCode || null,
    };
  }
}
