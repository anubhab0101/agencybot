import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ConversationsService } from './conversations.service';
import { ConversationQueryDto } from './dto/conversation-query.dto';
import { SendManualReplyDto } from './dto/send-manual-reply.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/types';

@UseGuards(JwtAuthGuard)
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  async list(
    @CurrentBusiness() businessId: string,
    @Query() query: ConversationQueryDto,
  ) {
    return this.conversationsService.listConversations(businessId, query);
  }

  @Get(':id')
  async getOne(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.conversationsService.getConversationById(businessId, id);
  }

  @Get(':id/messages')
  async getMessages(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.conversationsService.getMessages(businessId, id, { page, limit });
  }

  @Post(':id/messages')
  async sendManualReply(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendManualReplyDto,
  ) {
    return this.conversationsService.sendManualReply(businessId, id, user, dto);
  }

  @Post(':id/takeover')
  async takeover(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.conversationsService.takeoverConversation(businessId, id, user);
  }

  @Post(':id/release')
  async release(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.conversationsService.releaseConversation(businessId, id, user);
  }

  @Post(':id/close')
  async close(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.conversationsService.closeConversation(businessId, id);
  }

  @Post(':id/mark-won')
  async markWon(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
  ) {
    return this.conversationsService.markConversationWon(businessId, id, 'MANUAL_WON');
  }

  @Patch(':id')
  async update(
    @CurrentBusiness() businessId: string,
    @Param('id') id: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return this.conversationsService.updateConversation(businessId, id, dto);
  }
}
