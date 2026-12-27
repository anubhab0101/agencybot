import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ChannelType } from '../../../common/types';

class ChannelCredentialsDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pageId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8192)
  accessToken?: string;
}

export class ConnectChannelDto {
  @IsEnum(ChannelType)
  @IsNotEmpty()
  type: ChannelType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ChannelCredentialsDto)
  credentials?: ChannelCredentialsDto;
}
