import { PrismaClient } from '@prisma/client';
import * as dotenv from 'dotenv';

// Automatically load environment variables if not already populated
dotenv.config();

// Re-export all Prisma client types, enums, and generated models
export * from '@prisma/client';

// Re-export all TiDB Vector Search functions and types
export * from './vector-search.js';

/**
 * Global cache interface to maintain a single PrismaClient across hot-reloading
 * in Next.js and Node microservices without exhausting connection pools.
 */
declare global {
  // eslint-disable-next-line no-var
  var __agencybot_prisma__: PrismaClient | undefined;
}

/**
 * Helper to resolve and normalize the active database connection string.
 * Checks DATABASE_URL first, then falls back to TIDB_DATABASE_URL.
 * Automatically enforces `sslaccept=strict` and serverless connection pooling parameters
 * when connecting to TiDB Cloud Serverless clusters.
 */
export function getDatabaseUrl(): string {
  let url = process.env.DATABASE_URL || process.env.TIDB_DATABASE_URL;
  if (!url) {
    console.warn(
      '[AgencyBot Database] Neither DATABASE_URL nor TIDB_DATABASE_URL was found in environment. Using fallback localhost MySQL.'
    );
    return 'mysql://root:@localhost:3306/agencybot';
  }

  // TiDB Cloud Serverless SSL enforcement & connection pool optimization
  if (url.includes('tidbcloud.com')) {
    const hasSsl = url.includes('sslaccept=') || url.includes('sslmode=');
    if (!hasSsl) {
      const separator = url.includes('?') ? '&' : '?';
      url = `${url}${separator}sslaccept=strict`;
    }

    // Set serverless-friendly connection pool timeouts if not explicitly specified
    if (!url.includes('connect_timeout=')) {
      url = `${url}&connect_timeout=15`;
    }
    if (!url.includes('pool_timeout=')) {
      url = `${url}&pool_timeout=15`;
    }
  }

  return url;
}

/**
 * Utility to format a verified TiDB Cloud Serverless connection string.
 */
export function formatTiDBConnectionString(options: {
  user: string;
  password: string;
  host: string;
  port?: number;
  database?: string;
  connectionLimit?: number;
}): string {
  const {
    user,
    password,
    host,
    port = 4000,
    database = 'agencybot',
    connectionLimit = 10,
  } = options;

  const encodedUser = encodeURIComponent(user);
  const encodedPassword = encodeURIComponent(password);

  return `mysql://${encodedUser}:${encodedPassword}@${host}:${port}/${database}?sslaccept=strict&connection_limit=${connectionLimit}&connect_timeout=15&pool_timeout=15`;
}

/**
 * Creates and configures a PrismaClient instance optimized for TiDB Serverless & MySQL.
 */
export function createPrismaClient(): PrismaClient {
  const databaseUrl = getDatabaseUrl();

  return new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
      },
    },
    log:
      process.env.NODE_ENV === 'development'
        ? [
            { emit: 'event', level: 'query' },
            { emit: 'stdout', level: 'error' },
            { emit: 'stdout', level: 'warn' },
          ]
        : [{ emit: 'stdout', level: 'error' }],
  });
}

/**
 * Singleton PrismaClient instance.
 */
export const prisma: PrismaClient =
  globalThis.__agencybot_prisma__ ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__agencybot_prisma__ = prisma;
}

/**
 * Verifies live database connectivity and measures round-trip latency.
 * Safe to call in health checks, startup scripts, and CLI diagnostics.
 */
export async function checkDatabaseConnection(
  client: PrismaClient = prisma
): Promise<{ ok: boolean; message: string; version?: string; latencyMs: number }> {
  const startTime = Date.now();
  try {
    const result = await client.$queryRaw<Array<{ version?: string; '@@version'?: string }>>`
      SELECT VERSION() AS version;
    `;
    const latencyMs = Date.now() - startTime;
    const version = result[0]?.version || result[0]?.['@@version'] || 'Unknown';

    return {
      ok: true,
      message: 'Successfully connected to database',
      version,
      latencyMs,
    };
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    return {
      ok: false,
      message: `Database connection failed: ${error?.message || error}`,
      latencyMs,
    };
  }
}

/**
 * Gracefully disconnects PrismaClient connection pool.
 */
export async function disconnectPrisma(client: PrismaClient = prisma): Promise<void> {
  await client.$disconnect();
}

export default prisma;
