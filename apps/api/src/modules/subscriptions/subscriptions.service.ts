import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import {
  SubscriptionPlan,
  SubscriptionStatus,
  PaymentStatus,
  PaymentMethod,
} from '../../common/types';

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getSubscription(businessId: string) {
    let subscription = await this.prisma.subscription.findFirst({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      include: {
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!subscription) {
      // Auto-create a default starter subscription if missing
      const now = new Date();
      const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

      subscription = await this.prisma.subscription.create({
        data: {
          businessId,
          plan: SubscriptionPlan.STARTER,
          status: SubscriptionStatus.TRIAL,
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
          renewalDate: trialEnd,
          maxChannels: 2,
          maxConversationsPerMonth: 500,
        },
        include: {
          payments: true,
        },
      });
    }

    // Check status expiration
    return this.refreshSubscriptionStatus(subscription);
  }

  async updatePlan(businessId: string, dto: UpdatePlanDto) {
    const current = await this.getSubscription(businessId);

    const planLimits = this.getPlanDefaults(dto.plan);
    const renewalDate = dto.renewalDate
      ? new Date(dto.renewalDate)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    return this.prisma.subscription.update({
      where: { id: current.id },
      data: {
        plan: dto.plan,
        status: SubscriptionStatus.ACTIVE,
        maxChannels: dto.maxChannels || planLimits.maxChannels,
        maxConversationsPerMonth:
          dto.maxConversationsPerMonth || planLimits.maxConversationsPerMonth,
        currentPeriodStart: new Date(),
        currentPeriodEnd: renewalDate,
        renewalDate,
      },
    });
  }

  async recordManualPayment(
    businessId: string,
    subscriptionId: string,
    recordedByUserId: string,
    dto: CreatePaymentDto,
  ) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { id: subscriptionId, businessId },
    });

    if (!subscription) {
      throw new NotFoundException(`Subscription '${subscriptionId}' not found for business`);
    }

    const payment = await this.prisma.paymentRecord.create({
      data: {
        businessId,
        subscriptionId,
        amount: dto.amount,
        currency: (dto.currency || 'USD').trim().toUpperCase(),
        paymentMethod: dto.paymentMethod || PaymentMethod.MANUAL_TRANSFER,
        status: PaymentStatus.PENDING,
        referenceNote: dto.referenceNote,
        proofUrl: dto.proofUrl,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
        recordedByUserId,
      },
      include: {
        recordedBy: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    return payment;
  }

  async getPayments(businessId: string) {
    return this.prisma.paymentRecord.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      include: {
        recordedBy: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });
  }

  async verifyPayment(paymentId: string, verifiedByUserId: string, dto: VerifyPaymentDto) {
    if (dto.status !== PaymentStatus.APPROVED && dto.status !== PaymentStatus.REJECTED) {
      throw new BadRequestException('Payment verification status must be APPROVED or REJECTED');
    }

    return this.prisma.$transaction(async (transaction) => {
      const payment = await transaction.paymentRecord.findUnique({
        where: { id: paymentId },
        include: { subscription: true },
      });
      if (!payment) {
        throw new NotFoundException(`Payment record '${paymentId}' not found`);
      }
      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException('Payment has already been reviewed');
      }

      const note = dto.note?.trim();
      const updateResult = await transaction.paymentRecord.updateMany({
        where: { id: paymentId, status: PaymentStatus.PENDING },
        data: {
          status: dto.status,
          verifiedByUserId,
          referenceNote: note
            ? `${payment.referenceNote || ''}\n[Verification Note]: ${note}`
            : payment.referenceNote,
        },
      });
      if (updateResult.count !== 1) {
        throw new BadRequestException('Payment has already been reviewed');
      }

      if (dto.status === PaymentStatus.APPROVED && payment.subscriptionId) {
        const currentEnd = payment.subscription?.currentPeriodEnd || new Date();
        const now = new Date();
        const baseDate = currentEnd > now ? currentEnd : now;
        const newRenewalDate = new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        await transaction.subscription.update({
          where: { id: payment.subscriptionId },
          data: {
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: now,
            currentPeriodEnd: newRenewalDate,
            renewalDate: newRenewalDate,
          },
        });
      }

      return transaction.paymentRecord.findUnique({
        where: { id: paymentId },
        include: {
          recordedBy: { select: { id: true, name: true } },
          subscription: true,
        },
      });
    });
  }

  private async refreshSubscriptionStatus(subscription: any) {
    const now = new Date();
    if (
      subscription.renewalDate &&
      subscription.renewalDate < now &&
      subscription.status !== SubscriptionStatus.CANCELLED &&
      subscription.status !== SubscriptionStatus.PAST_DUE
    ) {
      return this.prisma.subscription.update({
        where: { id: subscription.id },
        data: { status: SubscriptionStatus.PAST_DUE },
      });
    }
    return subscription;
  }

  private getPlanDefaults(plan: SubscriptionPlan) {
    switch (plan) {
      case SubscriptionPlan.FREE:
        return { maxChannels: 1, maxConversationsPerMonth: 100 };
      case SubscriptionPlan.STARTER:
        return { maxChannels: 2, maxConversationsPerMonth: 500 };
      case SubscriptionPlan.PRO:
        return { maxChannels: 5, maxConversationsPerMonth: 2500 };
      case SubscriptionPlan.ENTERPRISE:
        return { maxChannels: 20, maxConversationsPerMonth: 20000 };
      default:
        return { maxChannels: 2, maxConversationsPerMonth: 500 };
    }
  }
}
