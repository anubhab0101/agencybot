import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log:
        process.env.NODE_ENV === 'development'
          ? [
              { emit: 'event', level: 'query' },
              { emit: 'stdout', level: 'info' },
              { emit: 'stdout', level: 'warn' },
              { emit: 'stdout', level: 'error' },
            ]
          : [{ emit: 'stdout', level: 'error' }],
    });
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('Connected successfully to TiDB / MySQL database');
    } catch (error) {
      this.logger.error('Failed to connect to TiDB database');
      if (process.env.NODE_ENV === 'production') throw error;
      // Local development can start without TiDB so the health endpoint remains available.
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Disconnected from TiDB database');
  }

  /**
   * Helper utility for clean multi-tenant scoping
   */
  forBusiness(businessId: string) {
    return {
      businessId,
    };
  }
}
