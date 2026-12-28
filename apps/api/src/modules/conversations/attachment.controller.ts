import { Controller, Get, NotFoundException, Param, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CurrentBusiness } from '../../common/decorators/current-business.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../common/types';
import { PrismaService } from '../prisma/prisma.service';

@Controller('conversations')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AttachmentController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':conversationId/messages/:messageId/attachment')
  @Roles(UserRole.AGENT) // Minimum inbox role; higher roles still need a business context.
  async getAttachment(
    @CurrentBusiness() businessId: string,
    @Param('conversationId') conversationId: string,
    @Param('messageId') id: string,
    @Res() res: Response,
  ) {
    const missing = () => new NotFoundException('Attachment not found');
    if (!/^[a-zA-Z0-9-]+$/.test(businessId)) throw missing();
    const message = await this.prisma.message.findFirst({
      where: { id, conversationId, businessId, conversation: { businessId } },
      select: { mediaUrl: true },
    });
    // Only the writer's exact local storage format is eligible, never an arbitrary path or URL.
    const prefix = `/uploads/whatsapp/${businessId}/whatsapp_${businessId}_`;
    if (!message?.mediaUrl?.startsWith(prefix)) throw missing();
    const timestamp = message.mediaUrl.slice(prefix.length);
    if (!/^\d{1,16}$/.test(timestamp)) throw missing();
    const file = resolve(process.cwd(), 'uploads', 'whatsapp', businessId, `whatsapp_${businessId}_${timestamp}`);
    try {
      if (await realpath(file) !== file || !(await stat(file)).isFile()) throw missing();
    } catch { throw missing(); }

    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'attachment', 'Content-Type': 'application/octet-stream' });
    await new Promise<void>((ok, fail) => res.sendFile(file, { cacheControl: false, lastModified: false },
      err => err ? fail(missing()) : ok()));
  }
}
