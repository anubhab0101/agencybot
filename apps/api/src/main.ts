import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger, RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { json, urlencoded, static as expressStatic, Request, Response, NextFunction } from 'express';
import * as path from 'path';
import * as fs from 'fs';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    cors: false, // Explicitly configure below
    bodyParser: false,
  });

  const captureRawBody = (request: Request, _response: Response, body: Buffer) => {
    (request as RawBodyRequest<Request>).rawBody = Buffer.from(body);
  };
  const standardJsonParser = json({ limit: '100kb', verify: captureRawBody });
  const whatsappWebhookJsonParser = json({ limit: '5mb', verify: captureRawBody });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const parser = request.path.startsWith('/api/webhooks/whatsapp/')
      ? whatsappWebhookJsonParser
      : standardJsonParser;
    parser(request, response, next);
  });
  app.use(urlencoded({ extended: true, limit: '100kb' }));

  // Serve uploaded media files (WhatsApp / Instagram attachments)
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use('/uploads', expressStatic(uploadsDir));

  const configService = app.get(ConfigService);
  const trustProxyValue = configService.get<string>('TRUST_PROXY', 'loopback').trim();
  const trustProxy =
    trustProxyValue === 'true'
      ? true
      : trustProxyValue === 'false'
        ? false
        : Number.isNaN(Number(trustProxyValue))
          ? trustProxyValue
          : Number(trustProxyValue);
  app.getHttpAdapter().getInstance().set('trust proxy', trustProxy);
  const rawPort = configService.get<string | number>('PORT', 3001);
  const port = typeof rawPort === 'string' ? parseInt(rawPort, 10) : rawPort;
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const isProduction = nodeEnv === 'production';

  const frontendUrl = configService.get<string>('FRONTEND_URL', 'http://localhost:3000');
  const corsOriginEnv =
    configService.get<string>('CORS_ORIGIN') || configService.get<string>('ALLOWED_ORIGINS', '');

  const allowedOrigins: string[] = [frontendUrl];
  if (corsOriginEnv) {
    corsOriginEnv.split(',').forEach((orig) => {
      const trimmed = orig.trim();
      if (trimmed && !allowedOrigins.includes(trimmed)) {
        allowedOrigins.push(trimmed);
      }
    });
  }

  // Enable graceful shutdown hooks for SIGTERM / SIGINT (critical for Railway & Docker)
  app.enableShutdownHooks();

  // 1. Global Prefix with health checks and static uploads excluded so they resolve directly
  app.setGlobalPrefix('api', {
    exclude: ['health', 'health/ready', 'api/health', 'api/health/ready', 'uploads/(.*)'],
  });

  // 2. Global Validation Pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // 3. Global Exception Filter
  app.useGlobalFilters(new GlobalExceptionFilter());

  // 4. Global Interceptors (Logging and ApiResponse transformation)
  app.useGlobalInterceptors(new LoggingInterceptor(), new TransformInterceptor());

  // 5. Hardened Production CORS Configuration
  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, server-to-server, curl, health probes)
      if (!origin) {
        return callback(null, true);
      }

      // Check allowed origins list
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      // In development/staging, permit local development hosts
      if (!isProduction) {
        if (
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          origin.endsWith('.local')
        ) {
          return callback(null, true);
        }
      }

      // In production, strictly reject untrusted origins
      logger.warn(`CORS rejected request from unauthorized origin: ${origin}`);
      return callback(new Error(`CORS origin '${origin}' is not permitted`));
    },
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: [
      'Origin',
      'X-Requested-With',
      'Content-Type',
      'Accept',
      'Authorization',
      'X-Business-ID',
      'x-business-id',
    ],
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-Tenant-ID',
      'Retry-After',
    ],
  });

  // 6. Socket.IO WebSocket Adapter
  app.useWebSocketAdapter(new IoAdapter(app));

  // Explicitly listen on 0.0.0.0 for containerized / Railway ingress routing
  await app.listen(port, '0.0.0.0');
  logger.log(`🚀 AgencyBot API server running on: http://0.0.0.0:${port}/api`);
  logger.log(`🩺 Health check accessible at: http://0.0.0.0:${port}/health`);
  logger.log(`🛡️  Security layer active: Argon2id, JWT validation, Multi-tenant middleware, Distributed Throttler`);
}

bootstrap();
