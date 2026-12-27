import { Controller, Get, Logger } from '@nestjs/common';
import { Public } from './common/decorators/public.decorator';
import { PrismaService } from './modules/prisma/prisma.service';
import { RedisService } from './modules/redis/redis.service';

@Controller()
export class AppController {
  private readonly logger = new Logger(AppController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Basic liveness probe (used by Railway / orchestrators to verify container is up)
   */
  @Public()
  @Get('health')
  getHealth() {
    return {
      status: 'ok',
      service: 'agencybot-api',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      memory: {
        heapUsedMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        rssMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
      },
    };
  }

  /**
   * Compatibility alias for consumers expecting prefix /api/health
   */
  @Public()
  @Get('api/health')
  getApiHealth() {
    return this.getHealth();
  }

  /**
   * Deep readiness probe (verifies database and Redis infrastructure dependencies)
   */
  @Public()
  @Get('health/ready')
  async getReadiness() {
    let dbStatus = 'healthy';
    let dbLatencyMs = 0;
    const dbStart = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - dbStart;
    } catch {
      dbStatus = 'unavailable';
      this.logger.warn('Database readiness check failed');
    }

    let redisStatus = 'healthy';
    let redisLatencyMs = 0;
    const redisStart = Date.now();
    try {
      const ping = await this.redis.ping();
      redisLatencyMs = Date.now() - redisStart;
      if (ping !== 'PONG') {
        redisStatus = `degraded: unexpected ping reply ${ping}`;
      }
    } catch {
      redisStatus = 'unavailable';
      this.logger.warn('Redis readiness check failed');
    }

    const isHealthy = dbStatus === 'healthy' && redisStatus === 'healthy';

    return {
      status: isHealthy ? 'ok' : 'degraded',
      service: 'agencybot-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: {
        database: {
          status: dbStatus,
          latencyMs: dbLatencyMs,
        },
        redis: {
          status: redisStatus,
          latencyMs: redisLatencyMs,
        },
      },
    };
  }

  /**
   * Compatibility alias for consumers expecting prefix /api/health/ready
   */
  @Public()
  @Get('api/health/ready')
  async getApiReadiness() {
    return this.getReadiness();
  }
}
