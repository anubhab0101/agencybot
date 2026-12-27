import {
  Controller,
  Get,
  Put,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser, UserRole } from '../../common/types';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get()
  async getSubscription(@CurrentBusiness() businessId: string) {
    return this.subscriptionsService.getSubscription(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN)
  @Put('plan')
  async updatePlan(
    @CurrentBusiness() businessId: string,
    @Body() dto: UpdatePlanDto,
  ) {
    return this.subscriptionsService.updatePlan(businessId, dto);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get('payments')
  async getPayments(@CurrentBusiness() businessId: string) {
    return this.subscriptionsService.getPayments(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post(':id/payments')
  async recordPayment(
    @CurrentBusiness() businessId: string,
    @Param('id') subscriptionId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.subscriptionsService.recordManualPayment(
      businessId,
      subscriptionId,
      user.id,
      dto,
    );
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN)
  @Patch('payments/:paymentId/verify')
  async verifyPayment(
    @Param('paymentId') paymentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerifyPaymentDto,
  ) {
    return this.subscriptionsService.verifyPayment(paymentId, user.id, dto);
  }
}
