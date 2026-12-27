import { IsDateString, IsEnum, IsInt, IsNotEmpty, IsOptional, Min } from 'class-validator';
import { SubscriptionPlan } from '../../../common/types';

export class UpdatePlanDto {
  @IsEnum(SubscriptionPlan)
  @IsNotEmpty()
  plan: SubscriptionPlan;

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
}
