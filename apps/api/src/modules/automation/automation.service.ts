import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsAppService } from '../channels/whatsapp.service';

const FOLLOW_UP_STAGES_MS = [
  60 * 60 * 1000, // 1 hour
  24 * 60 * 60 * 1000, // 24 hours
  72 * 60 * 60 * 1000, // 72 hours
];

const BROADCAST_DAILY_CAP = 70;
const BROADCAST_DELAYS_MS = [15_000, 30_000]; // Alternating 15s -> 30s -> 15s -> 30s

@Injectable()
export class AutomationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutomationService.name);
  private schedulerTimer: NodeJS.Timeout | null = null;
  private isTickRunning = false;
  private readonly activeBroadcastRuns = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsAppService: WhatsAppService,
  ) {}

  onModuleInit() {
    // Tick every 5 minutes for follow-ups, daily 6 AM summary, and broadcast continuation
    this.schedulerTimer = setInterval(() => {
      void this.runScheduledTasks();
    }, 5 * 60 * 1000);
    this.schedulerTimer.unref?.();
    this.logger.log('Automation scheduler initialized (follow-ups, 6 AM summary, broadcasts)');
  }

  onModuleDestroy() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private getLocalDateParts(date: Date, timezone: string): { dateKey: string; hour: number } {
    const tz = timezone && timezone.toUpperCase() !== 'UTC' ? timezone : 'Asia/Kolkata';
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hour12: false,
      }).formatToParts(date);
      const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
      return {
        dateKey: `${get('year')}-${get('month')}-${get('day')}`,
        hour: Number(get('hour')),
      };
    } catch {
      return {
        dateKey: date.toISOString().slice(0, 10),
        hour: date.getUTCHours(),
      };
    }
  }

  private async runScheduledTasks() {
    if (this.isTickRunning) return;
    this.isTickRunning = true;
    try {
      const businesses = await this.prisma.business.findMany({
        where: { active: true, isActive: true },
        include: { profile: { select: { contactInfo: true } } },
      });
      const now = new Date();

      for (const business of businesses) {
        const settings = (business.settings as Record<string, any>) || {};

        // 1. Daily 6:00 AM Summary Report
        if (settings.dailySummaryEnabled !== false) {
          const { dateKey, hour } = this.getLocalDateParts(now, business.timezone || 'Asia/Kolkata');
          if (hour === 6 && settings.lastDailySummaryDate !== dateKey) {
            await this.sendDailySummaryForBusiness(business.id, dateKey).catch((err: any) =>
              this.logger.warn(`6 AM summary failed for ${business.name}: ${err?.message}`),
            );
          }
        }

        // 2. Smart Follow-Ups (1h -> 24h -> 72h)
        if (settings.followUpsEnabled === true) {
          await this.processFollowUpsForBusiness(business.id, business.name, settings).catch((err: any) =>
            this.logger.warn(`Follow-up run failed for ${business.name}: ${err?.message}`),
          );
        }

        // 3. Resume pending daily broadcast batch (next 70 contacts on new day)
        const activeBroadcast = settings.activeBroadcast as Record<string, any> | undefined;
        if (
          activeBroadcast &&
          activeBroadcast.status === 'PENDING_NEXT_DAY' &&
          Array.isArray(activeBroadcast.pendingContactIds) &&
          activeBroadcast.pendingContactIds.length > 0
        ) {
          const { dateKey } = this.getLocalDateParts(now, business.timezone || 'Asia/Kolkata');
          if (activeBroadcast.lastRunDate !== dateKey) {
            void this.runBroadcastBatch(business.id);
          }
        }
      }
    } finally {
      this.isTickRunning = false;
    }
  }

  /* =========================================================================
   * 1.1 Automated Smart Follow-Ups (1h / 24h / 72h)
   * ========================================================================= */
  private async processFollowUpsForBusiness(
    businessId: string,
    businessName: string,
    settings: Record<string, any>,
  ) {
    if (!this.whatsAppService.isConnected(businessId)) return;

    const nowMs = Date.now();
    const conversations = await this.prisma.conversation.findMany({
      where: {
        businessId,
        platform: 'WHATSAPP',
        status: 'OPEN',
        humanTakeover: false,
      },
      include: {
        contact: true,
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 40,
    });

    const customTemplates = Array.isArray(settings.followUpTemplates)
      ? settings.followUpTemplates
      : [
          `Hi! Just checking in — koi aur sawaal ho ${businessName} ke baare me to bata dena.`,
          `Hey! Aapne pehle inquire kiya tha. Agar details, pricing ya slot chahiye to yahi reply kar dena.`,
          `Last quick check-in from ${businessName} — agar abhi requirement ho to hum ready hain help karne ke liye!`,
        ];

    let sentCount = 0;
    for (const conv of conversations) {
      if (sentCount >= 5) break; // Safety limit per tick
      const lastMsg = conv.messages[0];
      if (!lastMsg || lastMsg.direction !== 'OUTBOUND' || lastMsg.senderType !== 'BOT') continue;

      const meta = (conv.metadata as Record<string, any>) || {};
      const stage = Number(meta.followUpStage || 0);
      if (stage >= FOLLOW_UP_STAGES_MS.length) continue;

      // Reset if customer replied after last follow-up
      const waitMs = FOLLOW_UP_STAGES_MS[stage]!;
      const elapsed = nowMs - new Date(lastMsg.createdAt).getTime();
      if (elapsed < waitMs) continue;

      const target = conv.contact?.externalId || conv.contact?.phone;
      if (!target) continue;

      const followUpText = String(customTemplates[stage] || customTemplates[0]!).trim();
      try {
        await this.whatsAppService.sendText(businessId, target, followUpText);
        await this.prisma.message.create({
          data: {
            businessId,
            conversationId: conv.id,
            senderType: 'BOT',
            direction: 'OUTBOUND',
            status: 'SENT',
            content: followUpText,
            metadata: { followUpStage: stage + 1 },
          },
        });
        await this.prisma.conversation.update({
          where: { id: conv.id },
          data: {
            lastMessageAt: new Date(),
            metadata: {
              ...meta,
              followUpStage: stage + 1,
              lastFollowUpAt: new Date().toISOString(),
            } as any,
          },
        });
        sentCount++;
        await new Promise((r) => setTimeout(r, 1200));
      } catch (err: any) {
        this.logger.warn(`Follow-up send skipped for conv ${conv.id}: ${err?.message}`);
      }
    }
  }

  /* =========================================================================
   * 3.2 Daily 6:00 AM Summary Card (via ASAYLESTECH Master WhatsApp)
   * ========================================================================= */
  async sendDailySummaryForBusiness(businessId: string, dateKeyOverride?: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: { profile: { select: { contactInfo: true } } },
    });
    if (!business) throw new NotFoundException('Business not found');

    const settings = (business.settings as Record<string, any>) || {};
    const profileContact = (business.profile?.contactInfo as Record<string, any>) || {};
    const savedPhone = String(profileContact.phone || settings.phone || '').replace(/\D/g, '');
    const pairedDigits = this.whatsAppService.getPairedPhoneDigits(businessId);
    const targetDigits = savedPhone
      ? savedPhone.length === 10
        ? `91${savedPhone}`
        : savedPhone
      : pairedDigits;

    if (!targetDigits) {
      throw new BadRequestException('Business owner phone number is not configured.');
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [inboundMsgs, botMsgs, newConvs, takeovers, bookings, cancelled, orders] =
      await Promise.all([
        this.prisma.message.count({ where: { businessId, direction: 'INBOUND', createdAt: { gte: since } } }),
        this.prisma.message.count({ where: { businessId, direction: 'OUTBOUND', senderType: 'BOT', createdAt: { gte: since } } }),
        this.prisma.conversation.count({ where: { businessId, createdAt: { gte: since } } }),
        this.prisma.conversation.count({ where: { businessId, humanTakeover: true, updatedAt: { gte: since } } }),
        this.prisma.appointment.count({ where: { businessId, status: { in: ['CONFIRMED', 'PENDING'] }, createdAt: { gte: since } } }),
        this.prisma.appointment.count({ where: { businessId, status: 'CANCELLED', updatedAt: { gte: since } } }),
        this.prisma.order.count({ where: { businessId, createdAt: { gte: since } } }),
      ]);

    const { dateKey } = this.getLocalDateParts(new Date(), business.timezone || 'Asia/Kolkata');
    const summaryDate = dateKeyOverride || dateKey;

    const card = [
      '╭────────────────────╮',
      '│  ☀️ *DAILY 6AM REPORT* │',
      '╰────────────────────╯',
      `_${business.name} • ${summaryDate}_`,
      '',
      `▸ *New Chats (24h):* ${newConvs}`,
      `▸ *Customer Msgs:* ${inboundMsgs}`,
      `▸ *AI Replies Sent:* ${botMsgs}`,
      `▸ *Human Takeovers:* ${takeovers}`,
      `▸ *Bookings Made:* ${bookings}`,
      cancelled > 0 ? `▸ *Cancellations:* ${cancelled}` : '',
      `▸ *Orders Placed:* ${orders}`,
      '',
      '───────────────',
      '_Good morning! Have a great business day ahead._',
      '_BisbBot • ASAYLES_',
    ]
      .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
      .join('\n')
      .trim();

    const sent = await this.whatsAppService.sendWithMasterFallback(
      businessId,
      targetDigits,
      card,
    );

    await this.prisma.business.update({
      where: { id: businessId },
      data: {
        settings: {
          ...settings,
          lastDailySummaryDate: summaryDate,
        } as any,
      },
    });

    this.logger.log(
      `Sent Daily 6 AM summary via ${sent.usedSender} to ${targetDigits} (${business.name})`,
    );
    return { success: true, sentTo: targetDigits, usedSender: sent.usedSender, dateKey: summaryDate };
  }

  /* =========================================================================
   * 2.3 Rate-Limited Broadcast Campaigns (15s -> 30s -> 15s -> 30s, max 70/day)
   * ========================================================================= */
  async startBroadcast(
    businessId: string,
    payload: {
      message: string;
      targetSegment?: 'LATEST' | 'OPEN' | 'RECENT_30D';
      mediaUrl?: string;
      mediaType?: 'IMAGE' | 'PDF';
    },
  ) {
    const text = (payload.message || '').trim();
    if (!text) throw new BadRequestException('Broadcast message text is required.');
    if (!this.whatsAppService.isConnected(businessId)) {
      throw new BadRequestException('WhatsApp is not connected for this business.');
    }

    const segment = payload.targetSegment || 'LATEST';
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const conversations = await this.prisma.conversation.findMany({
      where: {
        businessId,
        platform: 'WHATSAPP',
        ...(segment === 'OPEN' ? { status: 'OPEN' } : {}),
        ...(segment === 'RECENT_30D' ? { lastMessageAt: { gte: since30d } } : {}),
      },
      orderBy: { lastMessageAt: 'desc' },
      select: { contactId: true },
      take: 1000,
    });

    const uniqueContactIds = Array.from(new Set(conversations.map((c) => c.contactId).filter(Boolean)));
    if (uniqueContactIds.length === 0) {
      throw new BadRequestException('No WhatsApp contacts found for this segment.');
    }

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { settings: true },
    });
    const settings = (business?.settings as Record<string, any>) || {};
    const campaign = {
      id: `bc-${Date.now()}`,
      message: text,
      mediaUrl: payload.mediaUrl?.trim() || undefined,
      mediaType: payload.mediaType || undefined,
      targetSegment: segment,
      totalContacts: uniqueContactIds.length,
      pendingContactIds: uniqueContactIds,
      sentContactIds: [] as string[],
      failedCount: 0,
      status: 'RUNNING',
      createdAt: new Date().toISOString(),
      lastRunDate: '',
    };

    await this.prisma.business.update({
      where: { id: businessId },
      data: {
        settings: {
          ...settings,
          activeBroadcast: campaign,
        } as any,
      },
    });

    void this.runBroadcastBatch(businessId);
    return {
      success: true,
      campaignId: campaign.id,
      totalContacts: uniqueContactIds.length,
      dailyCap: BROADCAST_DAILY_CAP,
      delayPattern: '15s -> 30s alternating',
    };
  }

  private async runBroadcastBatch(businessId: string) {
    if (this.activeBroadcastRuns.has(businessId)) return;
    this.activeBroadcastRuns.add(businessId);

    try {
      const business = await this.prisma.business.findUnique({
        where: { id: businessId },
        select: { timezone: true, settings: true },
      });
      if (!business) return;

      const settings = (business.settings as Record<string, any>) || {};
      const campaign = settings.activeBroadcast as Record<string, any> | undefined;
      if (!campaign || !Array.isArray(campaign.pendingContactIds)) return;

      const { dateKey } = this.getLocalDateParts(new Date(), business.timezone || 'Asia/Kolkata');
      const batchIds: string[] = campaign.pendingContactIds.slice(0, BROADCAST_DAILY_CAP);
      const remainingIds: string[] = campaign.pendingContactIds.slice(BROADCAST_DAILY_CAP);
      const sentIds: string[] = Array.isArray(campaign.sentContactIds) ? [...campaign.sentContactIds] : [];
      let failedCount = Number(campaign.failedCount || 0);

      for (let i = 0; i < batchIds.length; i++) {
        if (!this.whatsAppService.isConnected(businessId)) {
          this.logger.warn(`Broadcast paused for ${businessId}: WhatsApp disconnected.`);
          remainingIds.unshift(...batchIds.slice(i));
          break;
        }

        const contact = await this.prisma.contact.findFirst({
          where: { id: batchIds[i], businessId },
          select: { id: true, externalId: true, phone: true },
        });
        const target = contact?.externalId || contact?.phone;
        if (!target) {
          failedCount++;
          continue;
        }

        try {
          if (campaign.mediaUrl && campaign.mediaType === 'PDF') {
            await this.whatsAppService.sendDocument(businessId, target, {
              documentUrl: campaign.mediaUrl,
              fileName: 'brochure.pdf',
              mimetype: 'application/pdf',
              caption: campaign.message,
            });
          } else if (campaign.mediaUrl && campaign.mediaType === 'IMAGE') {
            await this.whatsAppService.sendMedia(
              businessId,
              target,
              campaign.mediaUrl,
              campaign.message,
            );
          } else {
            await this.whatsAppService.sendText(businessId, target, campaign.message);
          }
          sentIds.push(batchIds[i]!);
        } catch (err: any) {
          failedCount++;
          this.logger.warn(`Broadcast send failed to ${target}: ${err?.message}`);
        }

        // Strict alternating delay: 15s -> 30s -> 15s -> 30s...
        if (i < batchIds.length - 1) {
          const delayMs = BROADCAST_DELAYS_MS[i % BROADCAST_DELAYS_MS.length]!;
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }

      const nextStatus = remainingIds.length > 0 ? 'PENDING_NEXT_DAY' : 'COMPLETED';
      await this.prisma.business.update({
        where: { id: businessId },
        data: {
          settings: {
            ...settings,
            activeBroadcast: {
              ...campaign,
              pendingContactIds: remainingIds,
              sentContactIds: sentIds,
              failedCount,
              status: nextStatus,
              lastRunDate: dateKey,
              updatedAt: new Date().toISOString(),
            },
          } as any,
        },
      });
    } finally {
      this.activeBroadcastRuns.delete(businessId);
    }
  }

  async getBroadcastStatus(businessId: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { settings: true },
    });
    const settings = (business?.settings as Record<string, any>) || {};
    return {
      activeBroadcast: settings.activeBroadcast || null,
      dailyCap: BROADCAST_DAILY_CAP,
      delayPattern: '15s -> 30s alternating',
    };
  }

  async updateAutomationSettings(
    businessId: string,
    patch: { followUpsEnabled?: boolean; dailySummaryEnabled?: boolean; upiId?: string },
  ) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { settings: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    const settings = (business.settings as Record<string, any>) || {};
    const nextSettings: Record<string, any> = {
      ...settings,
      ...(typeof patch.followUpsEnabled === 'boolean' ? { followUpsEnabled: patch.followUpsEnabled } : {}),
      ...(typeof patch.dailySummaryEnabled === 'boolean' ? { dailySummaryEnabled: patch.dailySummaryEnabled } : {}),
      ...(patch.upiId !== undefined ? { upiId: patch.upiId.trim() } : {}),
    };
    await this.prisma.business.update({
      where: { id: businessId },
      data: { settings: nextSettings as any },
    });
    return {
      followUpsEnabled: Boolean(nextSettings.followUpsEnabled),
      dailySummaryEnabled: nextSettings.dailySummaryEnabled !== false,
      upiId: nextSettings.upiId || '',
      lastDailySummaryDate: nextSettings.lastDailySummaryDate || null,
    };
  }

  /* =========================================================================
   * 3.3 Self-Service Seller Onboarding Token Link
   * ========================================================================= */
  async createOnboardingLink(businessId: string, frontendBaseUrl?: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, name: true, settings: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    const token = randomBytes(20).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const settings = (business.settings as Record<string, any>) || {};

    await this.prisma.business.update({
      where: { id: businessId },
      data: {
        settings: {
          ...settings,
          onboardingToken: { token, expiresAt },
        } as any,
      },
    });

    const base = (frontendBaseUrl || process.env.FRONTEND_URL || 'https://agencybot-web.onrender.com')
      .trim()
      .replace(/\/+$/, '');
    return {
      token,
      expiresAt,
      onboardingUrl: `${base}/onboarding/${token}`,
    };
  }

  async resolveBusinessByOnboardingToken(token: string) {
    if (!token || token.length < 16) {
      throw new NotFoundException('Invalid onboarding link.');
    }
    const businesses = await this.prisma.business.findMany({
      include: { profile: true },
    });
    const matched = businesses.find((b) => {
      const s = (b.settings as Record<string, any>) || {};
      const ot = s.onboardingToken as { token?: string; expiresAt?: string } | undefined;
      if (!ot?.token || ot.token !== token) return false;
      if (ot.expiresAt && new Date(ot.expiresAt) < new Date()) return false;
      return true;
    });
    if (!matched) {
      throw new NotFoundException('Onboarding link is invalid or expired.');
    }
    return matched;
  }

  /* =========================================================================
   * 3.4 Analytics & Top Unanswered Questions
   * ========================================================================= */
  async getAnalytics(businessId: string) {
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [totalConvs, takeovers, messages, appointments, orders, business] =
      await Promise.all([
        this.prisma.conversation.count({ where: { businessId, createdAt: { gte: since30d } } }),
        this.prisma.conversation.count({
          where: { businessId, createdAt: { gte: since30d }, OR: [{ humanTakeover: true }, { status: 'TAKEN_OVER' }] },
        }),
        this.prisma.message.findMany({
          where: { businessId, createdAt: { gte: since30d }, direction: 'INBOUND' },
          select: { content: true, createdAt: true, conversationId: true },
          orderBy: { createdAt: 'desc' },
          take: 500,
        }),
        this.prisma.appointment.count({ where: { businessId, createdAt: { gte: since30d } } }),
        this.prisma.order.count({ where: { businessId, createdAt: { gte: since30d } } }),
        this.prisma.business.findUnique({ where: { id: businessId }, select: { timezone: true, settings: true } }),
      ]);

    const hourHistogram = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    const tz = business?.timezone || 'Asia/Kolkata';
    for (const msg of messages) {
      const { hour } = this.getLocalDateParts(msg.createdAt, tz);
      if (hourHistogram[hour]) hourHistogram[hour]!.count++;
    }

    const takeoverConvs = await this.prisma.conversation.findMany({
      where: { businessId, OR: [{ humanTakeover: true }, { status: 'TAKEN_OVER' }] },
      select: { id: true },
      take: 25,
    });
    const takeoverSet = new Set(takeoverConvs.map((c) => c.id));
    const unansweredQuestions = messages
      .filter((m) => takeoverSet.has(m.conversationId))
      .map((m) => (m.content || '').trim())
      .filter((t) => t.length >= 6 && !/^\[/.test(t))
      .slice(0, 10);

    const settings = (business?.settings as Record<string, any>) || {};
    const resolutionRate =
      totalConvs > 0 ? Math.round((Math.max(0, totalConvs - takeovers) / totalConvs) * 1000) / 10 : null;

    return {
      periodDays: 30,
      totalConversations: totalConvs,
      totalInboundMessages: messages.length,
      humanTakeovers: takeovers,
      aiResolutionRate: resolutionRate,
      appointmentsBooked: appointments,
      ordersPlaced: orders,
      peakHours: hourHistogram,
      topUnansweredQuestions: unansweredQuestions,
      automationSettings: {
        followUpsEnabled: Boolean(settings.followUpsEnabled),
        dailySummaryEnabled: settings.dailySummaryEnabled !== false,
        upiId: settings.upiId || '',
        lastDailySummaryDate: settings.lastDailySummaryDate || null,
      },
    };
  }
}
