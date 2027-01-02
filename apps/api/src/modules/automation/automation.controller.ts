import { Controller, Get, Post, Patch, Body, UseGuards } from '@nestjs/common';
import { AutomationService } from './automation.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator';
import { UserRole } from '../../common/types';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('automation')
export class AutomationController {
  constructor(private readonly automationService: AutomationService) {}

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get('analytics')
  async getAnalytics(@CurrentBusiness() businessId: string) {
    return this.automationService.getAnalytics(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Patch('settings')
  async updateSettings(
    @CurrentBusiness() businessId: string,
    @Body() body: { followUpsEnabled?: boolean; dailySummaryEnabled?: boolean; upiId?: string },
  ) {
    return this.automationService.updateAutomationSettings(businessId, body);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('daily-summary/send-now')
  async sendDailySummaryNow(@CurrentBusiness() businessId: string) {
    return this.automationService.sendDailySummaryForBusiness(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get('broadcasts')
  async getBroadcastStatus(@CurrentBusiness() businessId: string) {
    return this.automationService.getBroadcastStatus(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('broadcast')
  async startBroadcast(
    @CurrentBusiness() businessId: string,
    @Body()
    body: {
      message: string;
      targetSegment?: 'LATEST' | 'OPEN' | 'RECENT_30D';
      mediaUrl?: string;
      mediaType?: 'IMAGE' | 'PDF';
    },
  ) {
    return this.automationService.startBroadcast(businessId, body);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('onboarding-link')
  async createOnboardingLink(@CurrentBusiness() businessId: string) {
    return this.automationService.createOnboardingLink(businessId);
  }
}
