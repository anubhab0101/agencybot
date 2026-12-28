import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const DEFAULT_INTERVAL_MS = 60 * 1000; // 1 minute
const MIN_INTERVAL_MS = 1000; // 1 second minimum safety guard
const REQUEST_TIMEOUT_MS = 8000;

@Injectable()
export class KeepAliveService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KeepAliveService.name);
  private timer: NodeJS.Timeout | null = null;
  private isPinging = false;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const enabledRaw = this.configService.get<string>('KEEP_ALIVE_ENABLED');
    const isOnRender = Boolean(this.configService.get<string>('RENDER_EXTERNAL_URL'));
    const enabled =
      enabledRaw !== undefined
        ? enabledRaw.toLowerCase() === 'true'
        : isOnRender;
    const targetUrl = (
      this.configService.get<string>('KEEP_ALIVE_URL') ||
      this.buildDefaultHealthUrl()
    ).trim();

    if (!enabled || !targetUrl) {
      return;
    }

    const rawInterval = Number(
      this.configService.get<string>('KEEP_ALIVE_INTERVAL_MS', String(DEFAULT_INTERVAL_MS)),
    );
    const intervalMs =
      Number.isFinite(rawInterval) && rawInterval >= MIN_INTERVAL_MS
        ? rawInterval
        : DEFAULT_INTERVAL_MS;

    if (intervalMs < 60_000) {
      this.logger.warn(
        `KEEP_ALIVE_INTERVAL_MS=${intervalMs}ms is very aggressive (~${Math.round(86_400_000 / intervalMs)} pings/day). 60000ms (1 min) or higher is recommended.`,
      );
    }

    this.logger.log(`Keep-alive active: pinging ${targetUrl} every ${intervalMs}ms`);
    setTimeout(() => {
      void this.ping(targetUrl);
    }, 5_000).unref?.();
    this.timer = setInterval(() => {
      void this.ping(targetUrl);
    }, intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private buildDefaultHealthUrl(): string {
    const baseUrl = (
      this.configService.get<string>('RENDER_EXTERNAL_URL') ||
      this.configService.get<string>('API_BASE_URL') ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    return baseUrl ? `${baseUrl}/api/health` : '';
  }

  private async ping(url: string) {
    if (this.isPinging) return;
    this.isPinging = true;
    try {
      const response = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        this.logger.warn(`Keep-alive ping returned HTTP ${response.status} for ${url}`);
      } else {
        this.logger.log(`Keep-alive ping OK (${response.status}) -> ${url}`);
      }
    } catch (error: any) {
      this.logger.warn(`Keep-alive ping failed for ${url}: ${error?.message || error}`);
    } finally {
      this.isPinging = false;
    }
  }
}
