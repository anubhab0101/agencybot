import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { RequestWithUser } from '../types';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const { method, path, ip } = req;
    const businessId = req.businessId || 'anonymous';
    const userId = req.user?.id || 'unauthenticated';
    const now = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const res = context.switchToHttp().getResponse();
          const delay = Date.now() - now;
          this.logger.log(
            `[${method}] ${path} ${res.statusCode} +${delay}ms | Tenant: ${businessId} | User: ${userId} | IP: ${ip}`,
          );
        },
        error: (err) => {
          const delay = Date.now() - now;
          this.logger.error(
            `[${method}] ${path} FAILED +${delay}ms | Tenant: ${businessId} | User: ${userId} | Error: ${err.message}`,
          );
        },
      }),
    );
  }
}
