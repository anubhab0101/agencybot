import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { BusinessesService } from './businesses.service';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { ToggleActiveDto, ToggleAutomationDto } from './dto/toggle-status.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator';
import { AuthenticatedUser, UserRole } from '../../common/types';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  private checkTenantAccess(user: AuthenticatedUser, targetBusinessId: string) {
    if (user.role === UserRole.SUPERADMIN || user.role === UserRole.AGENCY_ADMIN) {
      return;
    }
    if (user.businessId !== targetBusinessId) {
      throw new ForbiddenException(
        'Cross-tenant access forbidden: You do not have permission to access or modify this business',
      );
    }
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN)
  @Post()
  async create(@Body() dto: CreateBusinessDto) {
    return this.businessesService.create(dto);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN)
  @Get()
  async findAll(@Query('search') search?: string, @Query('active') active?: string) {
    return this.businessesService.findAll({
      search,
      active: active !== undefined ? active === 'true' : undefined,
    });
  }

  @Get('current')
  async getCurrent(@CurrentBusiness() businessId: string) {
    return this.businessesService.findOne(businessId);
  }

  @Get('stats')
  async getStats(@CurrentBusiness() businessId: string) {
    return this.businessesService.getBusinessStats(businessId);
  }

  @Get(':id/stats')
  async getStatsById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.checkTenantAccess(user, id);
    return this.businessesService.getBusinessStats(id);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.checkTenantAccess(user, id);
    return this.businessesService.findOne(id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateBusinessDto,
  ) {
    this.checkTenantAccess(user, id);
    return this.businessesService.update(id, dto);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN)
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.businessesService.remove(id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN)
  @Patch(':id/active')
  async toggleActive(
    @Param('id') id: string,
    @Body() dto: ToggleActiveDto,
  ) {
    return this.businessesService.toggleActive(id, dto.active);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Patch(':id/automation')
  async toggleAutomation(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ToggleAutomationDto,
  ) {
    this.checkTenantAccess(user, id);
    return this.businessesService.toggleAutomation(id, dto.automationEnabled);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post(':id/verify-details')
  async verifyDetails(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.checkTenantAccess(user, id);
    return this.businessesService.verifyBusinessDetails(id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post(':id/agent-trigger')
  async triggerAgentCreation(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.checkTenantAccess(user, id);
    return this.businessesService.triggerAgentCreation(id);
  }
}
