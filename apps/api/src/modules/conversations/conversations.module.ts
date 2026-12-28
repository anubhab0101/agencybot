import { Module } from '@nestjs/common';
import { AttachmentController } from './attachment.controller';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [MessagingModule],
  controllers: [ConversationsController, AttachmentController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
