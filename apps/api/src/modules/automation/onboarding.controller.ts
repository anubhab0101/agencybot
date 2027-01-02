import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { AutomationService } from './automation.service';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsAppService } from '../channels/whatsapp.service';

/**
 * Public token-gated seller onboarding endpoints (no admin login needed).
 */
@Controller('onboarding')
export class OnboardingController {
  constructor(
    private readonly automationService: AutomationService,
    private readonly prisma: PrismaService,
    private readonly whatsAppService: WhatsAppService,
  ) {}

  @Get(':token')
  async getOnboardingInfo(@Param('token') token: string) {
    const business = await this.automationService.resolveBusinessByOnboardingToken(token);
    const settings = (business.settings as Record<string, any>) || {};
    const profileContact = (business.profile?.contactInfo as Record<string, any>) || {};
    const waStatus = await this.whatsAppService.getStatus(business.id);
    return {
      businessName: business.name,
      description: business.description || '',
      phone: profileContact.phone || settings.phone || '',
      email: profileContact.email || settings.email || '',
      upiId: settings.upiId || '',
      gstin: settings.gstin || '',
      whatsAppStatus: waStatus,
    };
  }

  @Post(':token')
  async saveOnboardingInfo(
    @Param('token') token: string,
    @Body()
    body: {
      description?: string;
      phone?: string;
      email?: string;
      upiId?: string;
      gstin?: string;
      faqTitle?: string;
      faqContent?: string;
    },
  ) {
    const business = await this.automationService.resolveBusinessByOnboardingToken(token);
    const settings = (business.settings as Record<string, any>) || {};
    const contactInfo = (business.profile?.contactInfo as Record<string, any>) || {};

    await this.prisma.business.update({
      where: { id: business.id },
      data: {
        description: body.description ?? business.description,
        settings: {
          ...settings,
          ...(body.phone !== undefined ? { phone: body.phone.trim() } : {}),
          ...(body.email !== undefined ? { email: body.email.trim() } : {}),
          ...(body.upiId !== undefined ? { upiId: body.upiId.trim() } : {}),
          ...(body.gstin !== undefined ? { gstin: body.gstin.trim() } : {}),
        } as any,
      },
    });

    await this.prisma.businessProfile.upsert({
      where: { businessId: business.id },
      create: {
        businessId: business.id,
        contactInfo: {
          ...contactInfo,
          ...(body.phone !== undefined ? { phone: body.phone.trim() } : {}),
          ...(body.email !== undefined ? { email: body.email.trim() } : {}),
        },
      },
      update: {
        contactInfo: {
          ...contactInfo,
          ...(body.phone !== undefined ? { phone: body.phone.trim() } : {}),
          ...(body.email !== undefined ? { email: body.email.trim() } : {}),
        },
      },
    });

    if (body.faqContent && body.faqContent.trim()) {
      await this.prisma.knowledgeEntry.create({
        data: {
          businessId: business.id,
          title: (body.faqTitle || `${business.name} FAQs & Pricing`).trim(),
          content: body.faqContent.trim(),
          type: 'FAQ',
          sourceType: 'MANUAL',
          isActive: true,
        },
      });
    }

    return { success: true };
  }

  @Post(':token/whatsapp-qr')
  async connectWhatsApp(@Param('token') token: string) {
    const business = await this.automationService.resolveBusinessByOnboardingToken(token);
    await this.whatsAppService.createInstance(business.id, business.name);
    return this.whatsAppService.getQRCode(business.id);
  }

  @Get(':token/whatsapp-status')
  async getWhatsAppStatus(@Param('token') token: string) {
    const business = await this.automationService.resolveBusinessByOnboardingToken(token);
    return this.whatsAppService.getStatus(business.id);
  }
}
