import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis;

  constructor(private readonly configService: ConfigService) {
    const redisUrl =
      this.configService.get<string>('REDIS_URL') ||
      this.configService.get<string>('REDISURL');

    const commonOptions = {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
      retryStrategy: (times: number) => {
        if (times > 5) {
          return null; // Stop retrying after 5 attempts
        }
        return Math.min(times * 200, 2000);
      },
    };

    if (redisUrl) {
      this.logger.log('Initializing Redis client via connection URL');
      this.client = new Redis(redisUrl, commonOptions);
    } else {
      const host = this.configService.get<string>('REDIS_HOST', 'localhost');
      const port = Number(this.configService.get<number>('REDIS_PORT', 6379));
      const password = this.configService.get<string>('REDIS_PASSWORD', undefined);

      this.client = new Redis({
        host,
        port,
        password: password || undefined,
        ...commonOptions,
      });
    }

    this.client.on('error', (err) => {
      this.logger.warn(`Redis Client Warning: ${err.message}`);
    });
  }

  async onModuleInit() {
    try {
      await this.client.connect();
      this.logger.log('Connected to Redis server');
    } catch (err: any) {
      this.logger.warn('Could not connect to Redis. Running in degraded cache mode.');
      if (this.configService.get<string>('NODE_ENV') === 'production') throw err;
    }
  }

  async onModuleDestroy() {
    if (this.client.status === 'ready' || this.client.status === 'connect') {
      await this.client.quit();
    }
    this.logger.log('Redis client disconnected');
  }

  getClient(): Redis {
    return this.client;
  }

  createClient(): Redis {
    return this.client.duplicate();
  }

  /**
   * Pings the Redis instance to verify responsiveness.
   */
  async ping(): Promise<string> {
    return this.client.ping();
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch {
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds) {
        await this.client.set(key, value, 'EX', ttlSeconds);
      } else {
        await this.client.set(key, value);
      }
    } catch (err: any) {
      this.logger.warn(`Redis set failed for key ${key}: ${err.message}`);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (err: any) {
      this.logger.warn(`Redis del failed for key ${key}: ${err.message}`);
    }
  }

  async publish(channel: string, message: string): Promise<number> {
    try {
      return await this.client.publish(channel, message);
    } catch {
      return 0;
    }
  }
}
