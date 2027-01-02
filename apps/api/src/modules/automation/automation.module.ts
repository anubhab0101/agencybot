import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MessagingModule } from '../messaging/messaging.module';
import { AutomationService } from './automation.service';
import { AutomationController } from './automation.controller';
import { OnboardingController } from './onboarding.controller';

@Module({
  imports: [PrismaModule, MessagingModule],
  controllers: [AutomationController, OnboardingController],
  providers: [AutomationService],
  exports: [AutomationService],
})
export class AutomationModule {}
