import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { KnowledgeService } from './knowledge.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CreateEntryDto } from './dto/create-entry.dto.js';
import { UpdateEntryDto } from './dto/update-entry.dto.js';
import { QueryKnowledgeDto } from './dto/query-knowledge.dto.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../../common/types/index.js';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator.js';

@Controller('knowledge')
@UseGuards(JwtAuthGuard, RolesGuard)
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  // ==========================================
  // CATEGORIES
  // ==========================================

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('categories')
  @HttpCode(HttpStatus.CREATED)
  async createCategory(
    @CurrentBusiness() businessId: string,
    @Body() dto: CreateCategoryDto
  ) {
    return this.knowledgeService.createCategory(businessId, dto);
  }

  @Get('categories')
  async getCategories(@CurrentBusiness() businessId: string) {
    return this.knowledgeService.getCategories(businessId);
  }

  @Get('categories/:id')
  async getCategoryById(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string
  ) {
    return this.knowledgeService.getCategoryById(businessId, id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Put('categories/:id')
  async updateCategory(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto
  ) {
    return this.knowledgeService.updateCategory(businessId, id, dto);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCategory(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string
  ) {
    return this.knowledgeService.deleteCategory(businessId, id);
  }

  // ==========================================
  // ENTRIES
  // ==========================================

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('entries')
  @HttpCode(HttpStatus.CREATED)
  async createEntry(
    @CurrentBusiness() businessId: string,
    @Body() dto: CreateEntryDto
  ) {
    return this.knowledgeService.createEntry(businessId, dto);
  }

  @Get('entries')
  async getEntries(
    @CurrentBusiness() businessId: string,
    @Query() query: QueryKnowledgeDto
  ) {
    return this.knowledgeService.getEntries(businessId, query);
  }

  @Get('entries/:id')
  async getEntryById(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string
  ) {
    return this.knowledgeService.getEntryById(businessId, id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Put('entries/:id')
  async updateEntry(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @Body() dto: UpdateEntryDto
  ) {
    return this.knowledgeService.updateEntry(businessId, id, dto);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Delete('entries/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEntry(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string
  ) {
    return this.knowledgeService.deleteEntry(businessId, id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('entries/:id/reindex')
  async reindexEntry(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string
  ) {
    return this.knowledgeService.reindexEntry(businessId, id);
  }
}
