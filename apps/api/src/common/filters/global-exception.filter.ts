import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const isProduction = process.env.NODE_ENV === 'production';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'An unexpected internal server error occurred';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
        error = exception.name;
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, any>;
        message = resObj.message || exception.message;
        error = resObj.error || exception.name;
      }
    } else if (this.isPrismaError(exception)) {
      const prismaRes = this.handlePrismaError(exception);
      status = prismaRes.status;
      message = prismaRes.message;
      error = prismaRes.error;
    } else if (exception instanceof Error) {
      if (!isProduction) {
        message = exception.message;
      }
      error = exception.name;
    }

    if (status >= 500) {
      this.logger.error(
        `[${request.method}] ${request.path} - Status: ${status} - Error: ${JSON.stringify(message)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else if (status === HttpStatus.TOO_MANY_REQUESTS) {
      this.logger.warn(`[${request.method}] ${request.path} - Rate Limit Exceeded (HTTP 429)`);
    } else {
      this.logger.warn(`[${request.method}] ${request.path} - Status: ${status} - Message: ${JSON.stringify(message)}`);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.path,
    });
  }

  private isPrismaError(exception: any): boolean {
    return (
      exception &&
      typeof exception === 'object' &&
      (exception.constructor?.name?.includes('Prisma') ||
        exception.code?.startsWith?.('P') ||
        exception.name?.includes('Prisma'))
    );
  }

  private handlePrismaError(exception: any): { status: number; message: string; error: string } {
    switch (exception.code) {
      case 'P2002': {
        const fields = exception.meta?.target ? ` (${Array.isArray(exception.meta.target) ? exception.meta.target.join(', ') : exception.meta.target})` : '';
        return {
          status: HttpStatus.CONFLICT,
          message: `Unique constraint violation${fields}. A record with this value already exists.`,
          error: 'Conflict',
        };
      }
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          message: exception.meta?.cause || 'Requested database record not found.',
          error: 'Not Found',
        };
      case 'P2003':
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Foreign key constraint failed on reference relation.',
          error: 'Bad Request',
        };
      default:
        return {
          status: HttpStatus.BAD_REQUEST,
          message: process.env.NODE_ENV === 'production' ? 'Database query failed.' : (exception.message || 'Database operation error'),
          error: 'Database Error',
        };
    }
  }
}
