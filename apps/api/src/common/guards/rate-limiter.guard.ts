import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Response, Request } from 'express';
import { RedisService } from '../../modules/redis/redis.service';
import { THROTTLE_KEY, SKIP_THROTTLE_KEY, ThrottleOptions } from '../decorators/throttle.decorator';

interface MemoryBucket {
  count: number;
  resetAt: number;
}

@Injectable()
export class RateLimiterGuard implements CanActivate {
  private readonly logger = new Logger(RateLimiterGuard.name);
  private readonly memoryBuckets = new Map<string, MemoryBucket>();
  private readonly DEFAULT_LIMIT = 120; // 120 requests
  private readonly DEFAULT_TTL = 60; // per 60 seconds

  constructor(
    private readonly reflector: Reflector,
    private readonly redisService: RedisService,
  ) {
    // Periodically clean up expired memory entries every 5 minutes
    setInterval(() => {
      const now = Date.now();
      for (const [key, bucket] of this.memoryBuckets.entries()) {
        if (bucket.resetAt <= now) {
          this.memoryBuckets.delete(key);
        }
      }
    }, 5 * 60 * 1000).unref();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isSkipped = this.reflector.getAllAndOverride<boolean>(SKIP_THROTTLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isSkipped) {
      return true;
    }

    const customOptions = this.reflector.getAllAndOverride<ThrottleOptions>(THROTTLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const limit = customOptions?.limit || this.DEFAULT_LIMIT;
    const ttl = customOptions?.ttl || this.DEFAULT_TTL;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    // Express resolves req.ip according to the explicitly configured TRUST_PROXY setting.
    // Never trust a caller-supplied X-Forwarded-For header directly; it would bypass limits.
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

    const routePath = typeof req.route?.path === 'string' ? req.route.path : req.path || '';
    const routeKey = `${req.method}:${req.baseUrl || ''}${routePath}`;
    const storageKey = `ratelimit:${routeKey}:${clientIp}`;

    const { currentCount, ttlRemaining } = await this.incrementAndCheck(storageKey, ttl);

    // Set standard RFC-compatible Rate Limit headers
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - currentCount));
    res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + ttlRemaining);

    if (currentCount > limit) {
      res.setHeader('Retry-After', ttlRemaining);
      this.logger.warn(`Rate limit exceeded for IP ${clientIp} on ${routeKey} (${currentCount}/${limit})`);
      throw new HttpException(
        {
          success: false,
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message: `Rate limit exceeded. Try again in ${ttlRemaining} second${ttlRemaining === 1 ? '' : 's'}.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private async incrementAndCheck(
    key: string,
    ttlSeconds: number,
  ): Promise<{ currentCount: number; ttlRemaining: number }> {
    const redis = this.redisService.getClient();

    if (redis && redis.status === 'ready') {
      try {
        const pipeline = redis.pipeline();
        pipeline.incr(key);
        pipeline.ttl(key);
        const results = await pipeline.exec();

        if (results && results[0] && results[1]) {
          const count = Number(results[0][1]);
          let ttl = Number(results[1][1]);

          // Set expiration if newly created key
          if (ttl === -1 || count === 1) {
            await redis.expire(key, ttlSeconds);
            ttl = ttlSeconds;
          }

          return {
            currentCount: count,
            ttlRemaining: Math.max(1, ttl),
          };
        }
      } catch (err: any) {
        this.logger.warn(`Redis rate limit pipeline failed: ${err.message}. Falling back to in-memory limiter.`);
      }
    }

    // In-memory sliding fallback
    const now = Date.now();
    let bucket = this.memoryBuckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = {
        count: 1,
        resetAt: now + ttlSeconds * 1000,
      };
      this.memoryBuckets.set(key, bucket);
      return {
        currentCount: 1,
        ttlRemaining: ttlSeconds,
      };
    }

    bucket.count += 1;
    const ttlRemaining = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return {
      currentCount: bucket.count,
      ttlRemaining,
    };
  }
}
