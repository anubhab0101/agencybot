import { IsEnum, IsOptional } from 'class-validator';
import { ConversationStatus } from '../../../common/types';

export class UpdateConversationDto {
  @IsEnum(ConversationStatus)
  @IsOptional()
  status?: ConversationStatus;

  @IsOptional()
  metadata?: Record<string, any>;
}
