import { IsEnum, IsOptional, IsString, IsNumberString } from 'class-validator';
import { ConversationStatus } from '../../../common/types';

export class ConversationQueryDto {
  @IsEnum(ConversationStatus)
  @IsOptional()
  status?: ConversationStatus;

  @IsString()
  @IsOptional()
  channelId?: string;

  @IsString()
  @IsOptional()
  search?: string;

  @IsOptional()
  humanTakeover?: string;

  @IsNumberString()
  @IsOptional()
  page?: string;

  @IsNumberString()
  @IsOptional()
  limit?: string;
}
