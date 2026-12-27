import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsEnum,
  MaxLength,
} from 'class-validator';
import { KnowledgeType } from '@prisma/client';

export enum KnowledgeSourceTypeEnum {
  MANUAL = 'MANUAL',
  FAQ = 'FAQ',
  DOCUMENT = 'DOCUMENT',
  SCRAPED = 'SCRAPED',
}

export class CreateEntryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsString()
  @IsNotEmpty()
  content: string;

  @IsString()
  @IsOptional()
  categoryId?: string;

  @IsEnum(KnowledgeType)
  @IsOptional()
  type?: KnowledgeType;

  @IsEnum(KnowledgeSourceTypeEnum)
  @IsOptional()
  sourceType?: KnowledgeSourceTypeEnum;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsOptional()
  metadata?: Record<string, unknown>;
}
