import { IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { SubscriptionPlan } from '../../../common/types';

export const BILLING_CYCLES = ['TRIAL', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export class UpdatePlanDto {
  @IsEnum(SubscriptionPlan)
  @IsOptional()
  plan?: SubscriptionPlan;

  @IsIn(BILLING_CYCLES)
  @IsOptional()
  billingCycle?: BillingCycle;

  @IsIn(['TRIAL', 'ACTIVE', 'PAUSED', 'CANCELLED', 'PAST_DUE', 'EXPIRED'])
  @IsOptional()
  status?: 'TRIAL' | 'ACTIVE' | 'PAUSED' | 'CANCELLED' | 'PAST_DUE' | 'EXPIRED';

  @IsInt()
  @Min(1)
  @IsOptional()
  maxChannels?: number;

  @IsInt()
  @Min(10)
  @IsOptional()
  maxConversationsPerMonth?: number;

  @IsDateString()
  @IsOptional()
  renewalDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
