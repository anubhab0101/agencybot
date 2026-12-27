import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SendManualReplyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content: string;

  @IsString()
  @IsOptional()
  @MaxLength(2048)
  mediaUrl?: string;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  mediaType?: string;
}
