import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { AuthenticatedUser, UserRole, SubscriptionPlan, SubscriptionStatus } from '../../common/types';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.validateSecurityConfig();
  }

  private validateSecurityConfig() {
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    const jwtSecret = this.configService.get<string>('JWT_SECRET', '');
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET', '');
    const isWeakSecret = (secret: string) =>
      secret.length < 32 || /supersecret|replace|your[_-]|example|changeme|default/i.test(secret);

    if (!jwtSecret || !refreshSecret) {
      throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be configured before the API starts');
    }
    if (isProd && (isWeakSecret(jwtSecret) || isWeakSecret(refreshSecret))) {
      throw new Error('FATAL: JWT_SECRET and JWT_REFRESH_SECRET must be strong, distinct secrets in production');
    }
    if (!isProd && (isWeakSecret(jwtSecret) || isWeakSecret(refreshSecret))) {
      this.logger.warn('Using a weak or placeholder JWT secret in development; replace both values before deployment.');
    }
    if (jwtSecret && refreshSecret && jwtSecret === refreshSecret) {
      throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different');
    }
  }

  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        business: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    try {
      const isPasswordValid = await argon2.verify(user.passwordHash, dto.password);
      if (!isPasswordValid) {
        throw new UnauthorizedException('Invalid email or password');
      }
    } catch (err: any) {
      this.logger.error(`Argon2 password verification failed: ${err.message}`);
      throw new UnauthorizedException('Invalid email or password');
    }

    // Verify business status if user is linked to a business and not SUPERADMIN
    if (
      user.business &&
      (!user.business.active || !user.business.isActive) &&
      user.role !== UserRole.SUPERADMIN
    ) {
      throw new ForbiddenException('Your business account has been suspended or deactivated');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
    };

    const tokens = await this.generateTokens(payload);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        businessId: user.businessId,
        business: user.business,
      },
      tokens,
    };
  }

  async register(dto: RegisterDto) {
    if (
      this.configService.get<string>('NODE_ENV') === 'production' &&
      this.configService.get<string>('ALLOW_PUBLIC_REGISTRATION') !== 'true'
    ) {
      throw new ForbiddenException('Public registration is disabled');
    }

    const normalizedEmail = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException('An account with this email address already exists');
    }

    // Argon2id hashing with OWASP recommended high-security parameters
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16, // 64 MB
      timeCost: 3,
      parallelism: 1,
    });

    const businessName = dto.businessName || `${dto.name}'s Agency`;
    const baseSlug = businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${baseSlug || 'biz'}-${randomBytes(4).toString('hex')}`;

    const user = await this.prisma.$transaction(async (transaction) => {
      const business = await transaction.business.create({
        data: {
          name: businessName,
          slug,
          active: true,
          isActive: true,
          automationEnabled: true,
          profile: { create: {} },
          subscriptions: {
            create: {
              plan: SubscriptionPlan.STARTER,
              status: SubscriptionStatus.TRIAL,
              currentPeriodStart: new Date(),
              currentPeriodEnd: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
              renewalDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
              maxChannels: 2,
              maxConversationsPerMonth: 500,
            },
          },
          agentConfig: {
            create: {
              name: 'Customer Support AI',
              model: 'nvidia/nemotron-3.5-super',
              textModel: 'nvidia/nemotron-3.5-super',
              systemPrompt: `You are an automated support assistant for ${businessName}. Respond politely, helpfully, and concisely. If you are unsure of an answer, acknowledge it and notify human support.`,
              temperature: 0.7,
              isActive: true,
              humanTakeoverThreshold: 0.8,
            },
          },
        },
      });

      return transaction.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          name: dto.name,
          phone: dto.phone,
          role: UserRole.BUSINESS_OWNER,
          businessId: business.id,
        },
        include: { business: true },
      });
    });

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
    };

    const tokens = await this.generateTokens(payload);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        businessId: user.businessId,
        business: user.business,
      },
      tokens,
    };
  }

  async refreshToken(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    try {
      const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET', '');
      if (!refreshSecret) throw new Error('JWT_REFRESH_SECRET is not configured');

      const decoded = await this.jwtService.verifyAsync(refreshToken, {
        secret: refreshSecret,
        algorithms: ['HS256'],
      });

      const user = await this.prisma.user.findUnique({
        where: { id: decoded.sub },
        include: { business: true },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('User account is inactive or no longer exists');
      }

      if (
      user.business &&
      (!user.business.active || !user.business.isActive) &&
      user.role !== UserRole.SUPERADMIN
    ) {
        throw new ForbiddenException('Business account has been suspended or deactivated');
      }

      const storedHash = user.refreshTokenHash;
      const suppliedHash = createHash('sha256').update(refreshToken).digest('hex');
      const stored = Buffer.from(storedHash || '', 'hex');
      const supplied = Buffer.from(suppliedHash, 'hex');
      if (stored.length !== supplied.length || !timingSafeEqual(stored, supplied)) {
        throw new UnauthorizedException('Refresh token has already been used or revoked');
      }

      const payload = {
        sub: user.id,
        email: user.email,
        role: user.role,
        businessId: user.businessId,
      };

      return this.generateTokens(payload, refreshToken);
    } catch (err: any) {
      if (err instanceof ForbiddenException) {
        throw err;
      }
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async logout(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
    return { success: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        business: {
          include: {
            subscriptions: {
              where: { status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL] } },
              take: 1,
            },
            channels: {
              select: {
                id: true,
                type: true,
                name: true,
                status: true,
                lastSyncAt: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { passwordHash: _passwordHash, refreshTokenHash: _refreshTokenHash, ...sanitizedUser } = user;
    return sanitizedUser;
  }

  private async generateTokens(
    payload: {
      sub: string;
      email: string;
      role: any;
      businessId?: string | null;
    },
    previousRefreshToken?: string,
  ) {
    const jwtSecret = this.configService.get<string>('JWT_SECRET', '');
    if (!jwtSecret) throw new Error('JWT_SECRET is not configured');
    const jwtExpiresIn = this.configService.get<string>('JWT_EXPIRES_IN', '7d');

    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET', '');
    if (!refreshSecret) throw new Error('JWT_REFRESH_SECRET is not configured');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '30d');

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: jwtSecret,
        expiresIn: jwtExpiresIn as any,
      }),
      this.jwtService.signAsync(
        { sub: payload.sub },
        {
          secret: refreshSecret,
          expiresIn: refreshExpiresIn as any,
        },
      ),
    ]);

    const nextRefreshHash = createHash('sha256').update(refreshToken).digest('hex');
    if (previousRefreshToken) {
      const previousHash = createHash('sha256').update(previousRefreshToken).digest('hex');
      const rotated = await this.prisma.user.updateMany({
        where: { id: payload.sub, refreshTokenHash: previousHash, isActive: true },
        data: { refreshTokenHash: nextRefreshHash },
      });
      if (rotated.count !== 1) {
        throw new UnauthorizedException('Refresh token has already been used or revoked');
      }
    } else {
      await this.prisma.user.update({
        where: { id: payload.sub },
        data: { refreshTokenHash: nextRefreshHash },
      });
    }

    return {
      accessToken,
      refreshToken,
      expiresIn: jwtExpiresIn,
    };
  }
}
