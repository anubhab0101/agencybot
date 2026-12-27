import { IsEnum, IsOptional, IsString } from 'class-validator';
import { ChannelStatus } from '../../../common/types';

export class UpdateChannelDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsEnum(ChannelStatus)
  @IsOptional()
  status?: ChannelStatus;

  @IsOptional()
  credentials?: Record<string, any>;
}
