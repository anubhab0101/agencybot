import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { RequestWithUser, UserRole } from '../types';

export const CurrentBusiness = createParamDecorator(
  (required = true, ctx: ExecutionContext): string | null => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;

    let businessId: string | undefined;

    if (user) {
      if (user.role === UserRole.SUPERADMIN || user.role === UserRole.AGENCY_ADMIN) {
        // Agency Admin / Super Admin can operate across tenants
        businessId =
          request.businessId ||
          (request.headers['x-business-id'] as string) ||
          (request.query?.businessId as string) ||
          user.businessId ||
          undefined;
      } else {
        // Tenant users are strictly bound to their assigned businessId
        businessId = user.businessId || undefined;
      }

      if (required && !businessId) {
        throw new ForbiddenException(
          'User is not associated with an active business tenant, and none was specified',
        );
      }

      return businessId || null;
    }

    if (required) {
      throw new UnauthorizedException('Authentication is required for business-scoped operations');
    }

    return null;
  },
);
