import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '../../common/types';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
      businessId?: string | null;
    };
  };
}

@WebSocketGateway({
  cors: {
    origin: (origin, callback) => {
      const allowedOrigins = (
        process.env.CORS_ORIGIN ||
        process.env.ALLOWED_ORIGINS ||
        process.env.FRONTEND_URL ||
        'http://localhost:3000'
      )
        .split(',')
        .map((allowedOrigin) => allowedOrigin.trim())
        .filter(Boolean);
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed'), false);
    },
    credentials: true,
  },
  namespace: '/',
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: AuthenticatedSocket) {
    const authToken = client.handshake.auth?.token;
    const headerToken = client.handshake.headers?.authorization;
    const rawToken = typeof authToken === 'string' ? authToken : headerToken;

    if (typeof rawToken !== 'string' || !rawToken.trim()) {
      this.logger.warn(`Rejected unauthenticated socket ${client.id}`);
      client.disconnect(true);
      return;
    }

    try {
      const token = rawToken.replace(/^Bearer\s+/i, '').trim();
      const jwtSecret = this.configService.get<string>('JWT_SECRET', '');
      if (!jwtSecret || !token) {
        throw new Error('Socket authentication is not configured');
      }

      const decoded = await this.jwtService.verifyAsync(token, {
        secret: jwtSecret,
        algorithms: ['HS256'],
      });
      const user = await this.prisma.user.findUnique({
        where: { id: decoded.sub },
        select: { id: true, email: true, name: true, role: true, businessId: true, isActive: true },
      });

      if (!user || !user.isActive) {
        throw new Error('Socket user is inactive');
      }
      if (user.businessId) {
        const business = await this.prisma.business.findUnique({
          where: { id: user.businessId },
          select: { isActive: true, active: true },
        });
        if (!business || !business.isActive || !business.active) {
          throw new Error('Socket business is inactive');
        }
      }

      client.data.user = {
        id: user.id,
        email: user.email,
        name: user.name || user.email,
        role: user.role as UserRole,
        businessId: user.businessId,
      };

      if (user.businessId) {
        client.join(`business:${user.businessId}`);
      }
    } catch {
      this.logger.warn(`Rejected socket authentication for client ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join_business_room')
  handleJoinBusiness(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { businessId: string },
  ) {
    if (!data?.businessId) {
      return { success: false, error: 'businessId is required' };
    }

    const user = client.data?.user;
    if (!user) {
      this.logger.warn(`Unauthenticated socket ${client.id} tried joining room business:${data.businessId}`);
      return { success: false, error: 'Authentication required to join business room' };
    }

    // Tenant isolation verification: Admin roles or matching tenant only
    const isAdmin = user.role === UserRole.SUPERADMIN || user.role === UserRole.AGENCY_ADMIN;
    if (!isAdmin && user.businessId !== data.businessId) {
      this.logger.warn(
        `Multi-tenant breach attempt blocked: Socket ${client.id} (tenant: ${user.businessId}) tried joining business:${data.businessId}`,
      );
      return { success: false, error: 'Access denied: You cannot join another business room' };
    }

    const room = `business:${data.businessId}`;
    client.join(room);
    this.logger.log(`Socket ${client.id} joined room ${room}`);
    return { event: 'joined_business_room', room, success: true };
  }

  @SubscribeMessage('leave_business_room')
  handleLeaveBusiness(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { businessId: string },
  ) {
    if (data?.businessId) {
      const room = `business:${data.businessId}`;
      client.leave(room);
      return { event: 'left_business_room', room, success: true };
    }
    return { success: false };
  }

  @SubscribeMessage('join_conversation_room')
  async handleJoinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    const user = client.data?.user;
    const conversationId = data?.conversationId;
    if (!user) {
      return { success: false, error: 'Authentication required' };
    }
    if (typeof conversationId !== 'string' || conversationId.length > 100) {
      return { success: false, error: 'Valid conversationId required' };
    }

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { businessId: true },
    });
    if (!conversation) {
      return { success: false, error: 'Conversation not found' };
    }

    const isAdmin = user.role === UserRole.SUPERADMIN || user.role === UserRole.AGENCY_ADMIN;
    if (!isAdmin && user.businessId !== conversation.businessId) {
      this.logger.warn(`Blocked cross-tenant conversation room join for socket ${client.id}`);
      return { success: false, error: 'Access denied' };
    }

    const room = `conversation:${conversationId}`;
    await client.join(room);
    return { event: 'joined_conversation_room', room, success: true };
  }

  @SubscribeMessage('leave_conversation_room')
  handleLeaveConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string },
  ) {
    if (data?.conversationId) {
      const room = `conversation:${data.conversationId}`;
      client.leave(room);
      return { event: 'left_conversation_room', room, success: true };
    }
    return { success: false };
  }

  @SubscribeMessage('typing_indicator')
  handleTypingIndicator(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string; isTyping: boolean },
  ) {
    const user = client.data?.user;
    const conversationId = data?.conversationId;
    const room = `conversation:${conversationId}`;
    if (
      !user ||
      typeof conversationId !== 'string' ||
      conversationId.length > 100 ||
      !client.rooms.has(room) ||
      typeof data.isTyping !== 'boolean'
    ) {
      return { success: false, error: 'Conversation access required' };
    }

    client.to(room).emit('typing_indicator', {
      conversationId,
      sender: user.name,
      isTyping: data.isTyping,
    });
    return { success: true };
  }

  // --- External trigger methods used by services ---

  emitNewMessage(businessId: string, conversationId: string, message: any) {
    if (!this.server) return;
    this.server.to(`conversation:${conversationId}`).emit('new_message', message);
    this.server.to(`business:${businessId}`).emit('new_message', { conversationId, message });
  }

  emitConversationUpdated(businessId: string, conversation: any) {
    if (!this.server) return;
    this.server.to(`conversation:${conversation.id}`).emit('conversation_updated', conversation);
    this.server.to(`business:${businessId}`).emit('conversation_updated', conversation);
  }

  emitHumanTakeoverAlert(businessId: string, alertData: any) {
    if (!this.server) return;
    this.server.to(`business:${businessId}`).emit('human_takeover_alert', alertData);
    if (alertData.conversationId) {
      this.server
        .to(`conversation:${alertData.conversationId}`)
        .emit('human_takeover_alert', alertData);
    }
  }

  emitChannelStatusChange(businessId: string, channelData: any) {
    if (!this.server) return;
    this.server.to(`business:${businessId}`).emit('channel_status_changed', channelData);
  }
}
