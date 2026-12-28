import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { IsString, IsOptional } from 'class-validator';
import { ChannelsService } from './channels.service';
import { WhatsAppService } from './whatsapp.service';
import { ConnectChannelDto } from './dto/connect-channel.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator';
import { UserRole } from '../../common/types';

export class SendMessageDto {
  @IsString()
  number!: string;

  @IsString()
  text!: string;
}

export class SendMediaDto {
  @IsString()
  number!: string;

  @IsString()
  mediaUrl!: string;

  @IsString()
  @IsOptional()
  caption?: string;
}

export class SendDocumentDto {
  @IsString()
  number!: string;

  @IsString()
  @IsOptional()
  documentUrl?: string;

  @IsString()
  @IsOptional()
  documentBase64?: string;

  @IsString()
  @IsOptional()
  fileName?: string;

  @IsString()
  @IsOptional()
  mimetype?: string;

  @IsString()
  @IsOptional()
  caption?: string;
}

export class RequestPairingCodeDto {
  @IsString()
  phone!: string;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('channels')
export class ChannelsController {
  constructor(
    private readonly channelsService: ChannelsService,
    private readonly whatsAppService: WhatsAppService,
  ) {}

  // ==========================================
  // WHATSAPP (DIRECT BAILEYS) ENDPOINTS
  // ==========================================

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('whatsapp/connect')
  async connectWhatsApp(
    @CurrentBusiness() businessId: string,
    @Body() dto: ConnectChannelDto,
  ) {
    if (dto.type !== 'WHATSAPP') {
      throw new BadRequestException('This endpoint is only for WhatsApp channels');
    }
    return this.whatsAppService.createInstance(businessId, dto.name);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get('whatsapp/qr')
  async getWhatsAppQr(@CurrentBusiness() businessId: string) {
    return this.whatsAppService.getQRCode(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('whatsapp/reconnect')
  async reconnectWhatsApp(@CurrentBusiness() businessId: string) {
    await this.whatsAppService.reconnect(businessId);
    return { success: true };
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('whatsapp/disconnect')
  async disconnectWhatsApp(@CurrentBusiness() businessId: string) {
    await this.whatsAppService.disconnect(businessId);
    return { success: true };
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get('whatsapp/status')
  async getWhatsAppStatus(@CurrentBusiness() businessId: string) {
    return this.whatsAppService.getStatus(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @HttpCode(HttpStatus.OK)
  @Post('whatsapp/pairing-code')
  async requestPairingCode(
    @CurrentBusiness() businessId: string,
    @Body() dto: RequestPairingCodeDto,
  ) {
    return this.whatsAppService.requestPairingCode(businessId, dto.phone);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @HttpCode(HttpStatus.OK)
  @Post('whatsapp/send')
  async sendWhatsAppMessage(
    @CurrentBusiness() businessId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.whatsAppService.sendText(businessId, dto.number, dto.text);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @HttpCode(HttpStatus.OK)
  @Post('whatsapp/send-media')
  async sendWhatsAppMedia(
    @CurrentBusiness() businessId: string,
    @Body() dto: SendMediaDto,
  ) {
    return this.whatsAppService.sendMedia(businessId, dto.number, dto.mediaUrl, dto.caption);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @HttpCode(HttpStatus.OK)
  @Post('whatsapp/send-document')
  async sendWhatsAppDocument(
    @CurrentBusiness() businessId: string,
    @Body() dto: SendDocumentDto,
  ) {
    return this.whatsAppService.sendDocument(businessId, dto.number, {
      documentUrl: dto.documentUrl,
      documentBase64: dto.documentBase64,
      fileName: dto.fileName,
      mimetype: dto.mimetype,
      caption: dto.caption,
    });
  }

  @Get()
  async listChannels(@CurrentBusiness() businessId: string) {
    return this.channelsService.listChannels(businessId);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post('connect')
  async connectChannel(
    @CurrentBusiness() businessId: string,
    @Body() dto: ConnectChannelDto,
  ) {
    return this.channelsService.connectChannel(businessId, dto);
  }

  @Get(':id')
  async getChannel(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.channelsService.getChannel(businessId, id);
  }

  @Get(':id/status')
  async getChannelStatus(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.channelsService.getChannelStatus(businessId, id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Get(':id/qr')
  async getQrCode(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.channelsService.getQrCode(businessId, id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Post(':id/disconnect')
  async disconnect(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.channelsService.disconnectChannel(businessId, id);
  }

  @Roles(UserRole.SUPERADMIN, UserRole.AGENCY_ADMIN, UserRole.BUSINESS_OWNER)
  @Delete(':id')
  async remove(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.channelsService.removeChannel(businessId, id);
  }
}
