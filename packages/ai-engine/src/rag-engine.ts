import { NemotronClient } from './nemotron-client.js';

export interface RetrievedChunk {
  id: string;
  content: string;
  entryTitle?: string;
  chunkIndex?: number;
  metadata?: Record<string, unknown> | null;
  distance: number;
  relevanceScore: number;
}

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  formattedContext: string;
  query: string;
  totalFound: number;
}

export interface DatabaseExecutor {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
  knowledgeChunk?: {
    findMany(args: unknown): Promise<any[]>;
  };
}

export interface RagEngineOptions {
  nemotronClient?: NemotronClient;
  dbClient?: DatabaseExecutor;
  similarityThreshold?: number; // e.g. 0.75
}

/**
 * Calculates cosine distance between two float vectors in JS memory as a fallback
 */
function cosineDistance(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length) return 1.0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i]!;
    const b = vecB[i]!;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 1.0;
  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  return 1.0 - similarity;
}

export class RagEngine {
  private readonly nemotron: NemotronClient;
  private readonly db?: DatabaseExecutor;
  private readonly defaultThreshold: number;

  constructor(options: RagEngineOptions = {}) {
    this.nemotron = options.nemotronClient || new NemotronClient();
    this.db = options.dbClient;
    this.defaultThreshold = options.similarityThreshold ?? 0.85; // Cosine distance threshold (lower is closer)
  }

  /**
   * Retrieves top-K context chunks from TiDB vector storage for a business query
   */
  async retrieveContext(
    businessId: string,
    query: string,
    limit = 5,
    customDb?: DatabaseExecutor
  ): Promise<RetrievalResult> {
    const db = customDb || this.db;
    const trimmedQuery = query.trim();

    if (!trimmedQuery) {
      return {
        chunks: [],
        formattedContext: '',
        query,
        totalFound: 0,
      };
    }

    // 1. Generate query embedding using Nemotron
    const embedding = await this.nemotron.generateEmbedding(trimmedQuery);
    const queryVector = Array.isArray(embedding[0])
      ? (embedding as number[][])[0]!
      : (embedding as number[]);

    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit) || 5));
    if (!Array.isArray(queryVector) || queryVector.length === 0 || !queryVector.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      throw new Error('Generated query embedding is empty or contains non-finite values.');
    }
    const vectorString = JSON.stringify(queryVector);

    let rawResults: any[] = [];

    // 2. Execute TiDB Vector Search using VEC_COSINE_DISTANCE
    if (db && typeof db.$queryRawUnsafe === 'function') {
      try {
        // Tier 1: Native TiDB VECTOR column query (PascalCase Prisma table names)
        const tidbSqlNative = `
          SELECT
            kc.id,
            kc.content,
            kc.chunkIndex,
            kc.metadata,
            ke.title AS entryTitle,
            VEC_COSINE_DISTANCE(kc.embedding, VEC_FROM_TEXT(?)) AS distance
          FROM KnowledgeChunk kc
          JOIN KnowledgeEntry ke ON kc.entryId = ke.id
          WHERE kc.businessId = ?
            AND ke.isActive = 1
            AND kc.embedding IS NOT NULL
          ORDER BY distance ASC
          LIMIT ?;
        `;
        rawResults = await db.$queryRawUnsafe(tidbSqlNative, vectorString, businessId, safeLimit);
      } catch {
        // Tier 2: TiDB TEXT-stored embedding converted via VEC_FROM_TEXT
        try {
          const tidbSqlTextVector = `
            SELECT
              kc.id,
              kc.content,
              kc.chunkIndex,
              kc.metadata,
              ke.title AS entryTitle,
              VEC_COSINE_DISTANCE(VEC_FROM_TEXT(kc.embedding), VEC_FROM_TEXT(?)) AS distance
            FROM KnowledgeChunk kc
            JOIN KnowledgeEntry ke ON kc.entryId = ke.id
            WHERE kc.businessId = ?
              AND ke.isActive = 1
              AND kc.embedding IS NOT NULL
            ORDER BY distance ASC
            LIMIT ?;
          `;
          rawResults = await db.$queryRawUnsafe(tidbSqlTextVector, vectorString, businessId, safeLimit);
        } catch (vectorErrorFallback) {
          console.warn(
            '[RagEngine] TiDB native VEC_COSINE_DISTANCE failed, attempting standard table fallback:',
            (vectorErrorFallback as Error).message
          );

          // Tier 3: Page through every embedded chunk and retain only the best matches.
          let loadedFromPrisma = false;
          if (db.knowledgeChunk?.findMany) {
            try {
              const pageSize = 500;
              let offset = 0;
              rawResults = [];
              while (true) {
                const chunksFromOrm = await db.knowledgeChunk.findMany({
                  where: {
                    businessId,
                    embedding: { not: null },
                    entry: { isActive: true },
                  },
                  include: { entry: { select: { title: true } } },
                  orderBy: { id: 'asc' },
                  skip: offset,
                  take: pageSize,
                });

                const scoredPage = chunksFromOrm.map((row: any) => {
                  let storedVec: number[] = [];
                  try {
                    storedVec =
                      typeof row.embedding === 'string'
                        ? JSON.parse(row.embedding)
                        : row.embedding || [];
                  } catch {
                    storedVec = [];
                  }
                  const distance =
                    Array.isArray(storedVec) && storedVec.length > 0
                      ? cosineDistance(queryVector, storedVec)
                      : 1.0;
                  return {
                    id: row.id,
                    content: row.content,
                    chunkIndex: row.chunkIndex,
                    metadata: row.metadata,
                    entryTitle: row.entry?.title || 'Knowledge Document',
                    distance,
                  };
                });

                rawResults = [...rawResults, ...scoredPage]
                  .sort((a: any, b: any) => a.distance - b.distance)
                  .slice(0, safeLimit);
                if (chunksFromOrm.length < pageSize) break;
                offset += chunksFromOrm.length;
              }
              loadedFromPrisma = true;
            } catch (ormErr) {
              console.warn('[RagEngine] Prisma ORM fallback failed, falling back to raw table scan:', (ormErr as Error).message);
            }
          }

          // Tier 4: Page through a standard SQL table scan when Prisma ORM is unavailable.
          if (!loadedFromPrisma) {
            try {
              const pageSize = 500;
              let offset = 0;
              rawResults = [];
              const fallbackSql = `
                SELECT
                  kc.id,
                  kc.content,
                  kc.chunkIndex,
                  kc.metadata,
                  kc.embedding,
                  ke.title AS entryTitle
                FROM KnowledgeChunk kc
                JOIN KnowledgeEntry ke ON kc.entryId = ke.id
                WHERE kc.businessId = ?
                  AND ke.isActive = 1
                  AND kc.embedding IS NOT NULL
                ORDER BY kc.id ASC
                LIMIT ? OFFSET ?;
              `;

              while (true) {
                const rows: any[] = await db.$queryRawUnsafe(fallbackSql, businessId, pageSize, offset);
                const scoredPage = rows.map((row) => {
                  let storedVec: number[] = [];
                  try {
                    storedVec =
                      typeof row.embedding === 'string'
                        ? JSON.parse(row.embedding)
                        : row.embedding;
                  } catch {
                    storedVec = [];
                  }
                  const distance =
                    Array.isArray(storedVec) && storedVec.length > 0
                      ? cosineDistance(queryVector, storedVec)
                      : 1.0;
                  return {
                    id: row.id,
                    content: row.content,
                    chunkIndex: row.chunkIndex,
                    metadata: row.metadata,
                    entryTitle: row.entryTitle,
                    distance,
                  };
                });

                rawResults = [...rawResults, ...scoredPage]
                  .sort((a, b) => a.distance - b.distance)
                  .slice(0, safeLimit);
                if (rows.length < pageSize) break;
                offset += rows.length;
              }
            } catch (fallbackError) {
              console.error('[RagEngine] All TiDB and table fallback queries failed:', (fallbackError as Error).message);
              rawResults = [];
            }
          }
        }
      }
    }

    // 3. Normalize results and filter
    const chunks: RetrievedChunk[] = rawResults
      .map((r: any) => {
        const parsedDistance = typeof r.distance === 'number' ? r.distance : parseFloat(String(r.distance ?? '1.0'));
        const distance = Number.isFinite(parsedDistance) ? parsedDistance : 1.0;
        const relevanceScore = Math.max(0, Math.min(1, 1 - distance));
        let metadata: Record<string, unknown> | null = null;
        if (r.metadata) {
          if (typeof r.metadata === 'string') {
            try {
              const parsed = JSON.parse(r.metadata);
              metadata = parsed && typeof parsed === 'object' ? parsed : null;
            } catch {
              metadata = null;
            }
          } else if (typeof r.metadata === 'object') {
            metadata = r.metadata;
          }
        }

        return {
          id: String(r.id),
          content: r.content,
          entryTitle: r.entryTitle || 'Business Document',
          chunkIndex: r.chunkIndex,
          metadata,
          distance,
          relevanceScore,
        };
      })
      .filter((c) => c.distance <= this.defaultThreshold);

    // 4. Format top chunks for prompt injection
    const formattedChunks = chunks
      .map((c, idx) => {
        const header = c.entryTitle ? `[Source ${idx + 1}: ${c.entryTitle}]` : `[Source ${idx + 1}]`;
        return `${header}\n${c.content.trim()}`;
      })
      .join('\n\n');

    return {
      chunks,
      formattedContext: formattedChunks,
      query: trimmedQuery,
      totalFound: chunks.length,
    };
  }
}
