import {
  Injectable,
  NestMiddleware,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Response, NextFunction } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { RequestWithUser, UserRole } from '../types';

@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantContextMiddleware.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async use(req: RequestWithUser, res: Response, next: NextFunction) {
    let resolvedTenantId: string | undefined;

    // 1. Check for Bearer token in Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const jwtSecret = this.configService.get<string>('JWT_SECRET', '');

      try {
        // Cryptographically verify token signature
        const decoded = await this.jwtService.verifyAsync(token, {
          secret: jwtSecret,
          algorithms: ['HS256'],
        });

        if (decoded) {
          req.user = {
            id: decoded.sub,
            email: decoded.email,
            name: decoded.name || decoded.email,
            role: decoded.role,
            businessId: decoded.businessId,
          };

          const userRole = decoded.role as UserRole;
          const userBusinessId = decoded.businessId;

          const requestedHeaderBizId = req.headers['x-business-id'] as string;
          const requestedQueryBizId = req.query?.businessId as string;
          const requestedBizId = requestedHeaderBizId || requestedQueryBizId;

          // Admin roles (SUPERADMIN, AGENCY_ADMIN) can switch tenant context
          if (userRole === UserRole.SUPERADMIN || userRole === UserRole.AGENCY_ADMIN) {
            resolvedTenantId = requestedBizId || userBusinessId || undefined;
          } else {
            // Regular tenant users (BUSINESS_OWNER, AGENT) are strictly locked to their own business
            if (requestedBizId && requestedBizId !== userBusinessId) {
              this.logger.warn(
                `Cross-tenant access attempt blocked: User ${decoded.sub} (${userBusinessId}) tried accessing tenant ${requestedBizId}`,
              );
              throw new ForbiddenException(
                'Cross-tenant access denied: You cannot access resources outside your business tenant',
              );
            }
            resolvedTenantId = userBusinessId || undefined;
          }
        }
      } catch (err: any) {
        if (err instanceof ForbiddenException) {
          return next(err);
        }
        // If JWT token verification fails, allow request to proceed so JwtAuthGuard can issue 401
      }
    }

    if (resolvedTenantId) {
      req.businessId = resolvedTenantId;
      req.tenantId = resolvedTenantId;
      res.setHeader('X-Tenant-ID', resolvedTenantId);
    }

    next();
  }
}
