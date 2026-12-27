import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { UserRole } from '../types';

const ROLE_HIERARCHY: Record<UserRole, number> = {
  [UserRole.SUPERADMIN]: 4,
  [UserRole.AGENCY_ADMIN]: 3,
  [UserRole.BUSINESS_OWNER]: 2,
  [UserRole.AGENT]: 1,
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<(UserRole | string)[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user) {
      throw new UnauthorizedException('Authentication required to access this resource');
    }

    // 1. SUPERADMIN has universal bypass
    if (user.role === UserRole.SUPERADMIN) {
      return true;
    }

    // 2. Exact match check
    if (requiredRoles.includes(user.role)) {
      return true;
    }

    // 3. Hierarchical permission check (e.g. AGENCY_ADMIN can access BUSINESS_OWNER endpoints)
    const userLevel = ROLE_HIERARCHY[user.role as UserRole] || 0;
    const minRequiredLevel = Math.min(
      ...requiredRoles
        .map((r) => ROLE_HIERARCHY[r as UserRole] || Infinity)
        .filter((lvl) => lvl !== Infinity),
    );

    if (minRequiredLevel !== Infinity && userLevel >= minRequiredLevel) {
      return true;
    }

    throw new ForbiddenException(
      `Access denied: Required role '${requiredRoles.join(' or ')}', but your role is '${user.role}'`,
    );
  }
}
