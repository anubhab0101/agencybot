import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from '../prisma/prisma.module.js';
import { WebhookController } from './webhook.controller.js';
import { MessagingService } from './messaging.service.js';
import { EvolutionApiClient } from './evolution-api.client.js';
import { InstagramApiClient } from './instagram-api.client.js';
import { MessageNormalizer } from './message-normalizer.js';
import { MediaHandler } from './media-handler.js';
import { MessageProcessorWorker } from './queue/message-processor.worker.js';
import { WhatsAppService } from '../channels/whatsapp.service.js';

@Module({
  imports: [
    PrismaModule,
    BullModule.registerQueue({
      name: 'messaging-queue',
    }),
  ],
  controllers: [WebhookController],
  providers: [
    MessagingService,
    EvolutionApiClient,
    InstagramApiClient,
    MessageNormalizer,
    MediaHandler,
    MessageProcessorWorker,
    WhatsAppService,
  ],
  exports: [
    MessagingService,
    EvolutionApiClient,
    InstagramApiClient,
    MessageNormalizer,
    MediaHandler,
    WhatsAppService,
  ],
})
export class MessagingModule {}
