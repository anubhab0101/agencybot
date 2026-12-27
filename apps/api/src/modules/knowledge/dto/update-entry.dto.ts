import {
  IsString,
  IsOptional,
  IsBoolean,
  IsEnum,
  MaxLength,
} from 'class-validator';
import { KnowledgeType } from '@prisma/client';
import { KnowledgeSourceTypeEnum } from './create-entry.dto.js';

export class UpdateEntryDto {
  @IsString()
  @IsOptional()
  @MaxLength(255)
  title?: string;

  @IsString()
  @IsOptional()
  content?: string;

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
