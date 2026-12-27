import { PrismaClient, Prisma, KnowledgeType } from '@prisma/client';

/**
 * Options for performing semantic vector search against KnowledgeChunk in TiDB.
 */
export interface VectorSearchOptions {
  /**
   * The business ID scoping the knowledge base search (multi-tenant boundary)
   */
  businessId: string;

  /**
   * Query embedding vector. Can be an array of floats (e.g. 1024 or 1536 dimensions).
   * or a pre-formatted JSON string e.g. '[0.12, -0.45, ...]'
   */
  queryVector: number[] | string;

  /**
   * Maximum number of chunks to return (default: 5)
   */
  limit?: number;

  /**
   * Minimum relevance score between 0.0 and 1.0 (default: 0.60).
   * Relevance score is computed as (1 - cosine_distance).
   */
  minScore?: number;

  /**
   * Maximum cosine distance between 0.0 and 2.0 (default: 0.40, equivalent to minScore 0.60).
   * Note: 0.0 = identical, 1.0 = orthogonal, 2.0 = opposite.
   */
  maxDistance?: number;

  /**
   * Optional category ID to filter knowledge entries
   */
  categoryId?: string;

  /**
   * Optional KnowledgeEntry type to filter (e.g. FAQ, SERVICE, POLICY, PRODUCT, PRICING)
   */
  type?: KnowledgeType | keyof typeof KnowledgeType;

  /**
   * Whether to query the column using TiDB native VECTOR type directly (true),
   * or cast via VEC_FROM_TEXT() for text storage (false). Default: auto-detects.
   */
  useNativeVector?: boolean;
}

/**
 * Result item returned by TiDB vector search with associated entry metadata.
 */
export interface VectorSearchResult {
  /**
   * KnowledgeChunk ID (converted to string to ensure JSON serialization safety for BigInt)
   */
  id: string;

  /**
   * Parent KnowledgeEntry ID
   */
  entryId: string;

  /**
   * Business ID
   */
  businessId: string;

  /**
   * Chunk index within the entry
   */
  chunkIndex: number;

  /**
   * Text content of the chunk
   */
  content: string;

  /**
   * Raw cosine distance from query vector (0.0 = identical)
   */
  distance: number;

  /**
   * Normalized relevance score from 0.0 to 1.0 (1.0 = exact match)
   */
  score: number;

  /**
   * Title of the parent KnowledgeEntry
   */
  entryTitle: string;

  /**
   * Type of the parent KnowledgeEntry (FAQ, SERVICE, POLICY, etc.)
   */
  entryType: string;

  /**
   * Category ID of the entry (if assigned)
   */
  categoryId: string | null;

  /**
   * Category name (if assigned)
   */
  categoryName: string | null;
}

/**
 * Options for inserting or updating a KnowledgeChunk.
 */
export interface InsertChunkOptions {
  entryId: string;
  businessId: string;
  chunkIndex: number;
  content: string;
  embedding?: number[] | string | null;
}

/**
 * Formats and validates a JavaScript float array or JSON string into the standard SQL vector string '[0.12,-0.34,...]'.
 */
export function formatVector(vector: number[] | string): string {
  let arr: number[];
  if (typeof vector === 'string') {
    const trimmed = vector.trim();
    if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
      throw new Error('Vector string must be formatted as JSON array "[0.1, 0.2, ...]"');
    }
    try {
      arr = JSON.parse(trimmed);
    } catch {
      throw new Error('Vector string is not a valid JSON array');
    }
  } else if (Array.isArray(vector)) {
    arr = vector;
  } else {
    throw new Error('Vector must be an array of numbers or a JSON array string');
  }

  if (!Array.isArray(arr) || arr.length === 0) {
    throw new Error('Vector array cannot be empty');
  }

  arr = arr.map((value, index) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Vector element at index ${index} is not a valid finite number`);
    }
    return value;
  });

  return JSON.stringify(arr);
}

/**
 * Parses a vector string '[0.12,-0.34,...]' back into a JavaScript number array.
 */
export function parseVector(vectorString: string | null | undefined): number[] {
  if (!vectorString) return [];
  try {
    const parsed = JSON.parse(vectorString);
    if (Array.isArray(parsed)) {
      return parsed.map(Number);
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Computes cosine similarity between two JavaScript float vectors in memory (utility fallback).
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i] ?? 0;
    const b = vecB[i] ?? 0;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;
  return dotProduct / denominator;
}

/**
 * Performs semantic vector search on KnowledgeChunks using TiDB's native vector search function VEC_COSINE_DISTANCE.
 * 
 * Supports both:
 * 1. Native TiDB VECTOR column: VEC_COSINE_DISTANCE(embedding, queryVector)
 * 2. Fallback TEXT column: VEC_COSINE_DISTANCE(VEC_FROM_TEXT(embedding), VEC_FROM_TEXT(queryVector))
 */
export async function searchSimilarChunks(
  prisma: PrismaClient,
  options: VectorSearchOptions
): Promise<VectorSearchResult[]> {
  const {
    businessId,
    queryVector,
    limit = 5,
    minScore,
    maxDistance: customMaxDistance,
    categoryId,
    type,
    useNativeVector = true,
  } = options;

  const vectorString = formatVector(queryVector);

  // Compute effective maximum distance threshold
  const maxDistance = customMaxDistance !== undefined
    ? customMaxDistance
    : minScore !== undefined
      ? Math.max(0, 1 - minScore)
      : 0.40; // Default distance 0.40 <=> score 0.60

  try {
    if (useNativeVector) {
      // Query 1: Native TiDB VECTOR type (HNSW indexed)
      return await executeNativeVectorSearch(
        prisma,
        businessId,
        vectorString,
        limit,
        maxDistance,
        categoryId,
        type
      );
    } else {
      // Query 2: TEXT representation using VEC_FROM_TEXT
      return await executeTextVectorSearch(
        prisma,
        businessId,
        vectorString,
        limit,
        maxDistance,
        categoryId,
        type
      );
    }
  } catch (error) {
    // If native VECTOR syntax fails (e.g. column is currently TEXT), gracefully fallback to VEC_FROM_TEXT
    if (useNativeVector) {
      return await executeTextVectorSearch(
        prisma,
        businessId,
        vectorString,
        limit,
        maxDistance,
        categoryId,
        type
      );
    }
    throw error;
  }
}

/**
 * Internal runner for Native TiDB VECTOR column search.
 */
async function executeNativeVectorSearch(
  prisma: PrismaClient,
  businessId: string,
  vectorString: string,
  limit: number,
  maxDistance: number,
  categoryId?: string,
  type?: KnowledgeType | keyof typeof KnowledgeType
): Promise<VectorSearchResult[]> {
  // Note: TiDB's cost-based optimizer requires a constant vector literal in the query
  // to push down similarity search into the TiFlash HNSW index. Since formatVector ensures
  // strictly validated finite numeric JSON, embedding as a SQL string literal via Prisma.raw is safe
  // and enables sub-millisecond HNSW index traversal.
  const vectorLiteral = Prisma.raw(`'${vectorString}'`);

  const query = Prisma.sql`
    SELECT 
      kc.id,
      kc.entryId,
      kc.businessId,
      kc.chunkIndex,
      kc.content,
      VEC_COSINE_DISTANCE(kc.embedding, ${vectorLiteral}) AS distance,
      ke.title AS entryTitle,
      ke.type AS entryType,
      ke.categoryId AS categoryId,
      cat.name AS categoryName
    FROM KnowledgeChunk kc
    INNER JOIN KnowledgeEntry ke ON kc.entryId = ke.id
    LEFT JOIN KnowledgeCategory cat ON ke.categoryId = cat.id
    WHERE kc.businessId = ${businessId}
      AND ke.isActive = TRUE
      AND kc.embedding IS NOT NULL
      ${categoryId ? Prisma.sql`AND ke.categoryId = ${categoryId}` : Prisma.empty}
      ${type ? Prisma.sql`AND ke.type = ${type}` : Prisma.empty}
    HAVING distance <= ${maxDistance}
    ORDER BY distance ASC
    LIMIT ${limit};
  `;

  const rows = await prisma.$queryRaw<Array<{
    id: bigint | number | string;
    entryId: string;
    businessId: string;
    chunkIndex: number;
    content: string;
    distance: number;
    entryTitle: string;
    entryType: string;
    categoryId: string | null;
    categoryName: string | null;
  }>>(query);

  return rows.map((row) => {
    const distance = Number(row.distance);
    const score = Math.max(0, Math.min(1, 1 - distance));
    return {
      id: row.id.toString(),
      entryId: row.entryId,
      businessId: row.businessId,
      chunkIndex: row.chunkIndex,
      content: row.content,
      distance,
      score,
      entryTitle: row.entryTitle,
      entryType: row.entryType,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
    };
  });
}

/**
 * Internal runner for TEXT column using VEC_FROM_TEXT function.
 */
async function executeTextVectorSearch(
  prisma: PrismaClient,
  businessId: string,
  vectorString: string,
  limit: number,
  maxDistance: number,
  categoryId?: string,
  type?: KnowledgeType | keyof typeof KnowledgeType
): Promise<VectorSearchResult[]> {
  const vectorLiteral = Prisma.raw(`'${vectorString}'`);

  const query = Prisma.sql`
    SELECT 
      kc.id,
      kc.entryId,
      kc.businessId,
      kc.chunkIndex,
      kc.content,
      VEC_COSINE_DISTANCE(VEC_FROM_TEXT(kc.embedding), VEC_FROM_TEXT(${vectorLiteral})) AS distance,
      ke.title AS entryTitle,
      ke.type AS entryType,
      ke.categoryId AS categoryId,
      cat.name AS categoryName
    FROM KnowledgeChunk kc
    INNER JOIN KnowledgeEntry ke ON kc.entryId = ke.id
    LEFT JOIN KnowledgeCategory cat ON ke.categoryId = cat.id
    WHERE kc.businessId = ${businessId}
      AND ke.isActive = TRUE
      AND kc.embedding IS NOT NULL
      ${categoryId ? Prisma.sql`AND ke.categoryId = ${categoryId}` : Prisma.empty}
      ${type ? Prisma.sql`AND ke.type = ${type}` : Prisma.empty}
    HAVING distance <= ${maxDistance}
    ORDER BY distance ASC
    LIMIT ${limit};
  `;

  const rows = await prisma.$queryRaw<Array<{
    id: bigint | number | string;
    entryId: string;
    businessId: string;
    chunkIndex: number;
    content: string;
    distance: number;
    entryTitle: string;
    entryType: string;
    categoryId: string | null;
    categoryName: string | null;
  }>>(query);

  return rows.map((row) => {
    const distance = Number(row.distance);
    const score = Math.max(0, Math.min(1, 1 - distance));
    return {
      id: row.id.toString(),
      entryId: row.entryId,
      businessId: row.businessId,
      chunkIndex: row.chunkIndex,
      content: row.content,
      distance,
      score,
      entryTitle: row.entryTitle,
      entryType: row.entryType,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
    };
  });
}

/**
 * Inserts a single KnowledgeChunk with embedding.
 */
export async function insertKnowledgeChunk(
  prisma: PrismaClient,
  chunk: InsertChunkOptions
): Promise<string> {
  const embeddingString = chunk.embedding ? formatVector(chunk.embedding) : null;

  const created = await prisma.knowledgeChunk.create({
    data: {
      entryId: chunk.entryId,
      businessId: chunk.businessId,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      embedding: embeddingString,
    },
    select: {
      id: true,
    },
  });

  return created.id.toString();
}

/**
 * Batch inserts KnowledgeChunks with embeddings in a single transaction.
 */
export async function insertKnowledgeChunksBatch(
  prisma: PrismaClient,
  chunks: InsertChunkOptions[]
): Promise<number> {
  if (chunks.length === 0) return 0;

  const data = chunks.map((chunk) => ({
    entryId: chunk.entryId,
    businessId: chunk.businessId,
    chunkIndex: chunk.chunkIndex,
    content: chunk.content,
    embedding: chunk.embedding ? formatVector(chunk.embedding) : null,
  }));

  const result = await prisma.knowledgeChunk.createMany({
    data,
  });

  return result.count;
}

/**
 * TiDB Vector DDL initialization helper.
 * Executes the DDL statements on TiDB Cloud to convert the embedding column to native VECTOR
 * and build an HNSW index for sub-millisecond similarity search.
 *
 * @param prisma PrismaClient instance
 * @param dimensions Vector dimensionality (1024 for NVIDIA nv-embedqa-e5-v5).
 */
export async function initTiDBVectorTable(
  prisma: PrismaClient,
  dimensions = 1024
): Promise<{ success: boolean; message: string }> {
  if (!Number.isInteger(dimensions) || dimensions < 1 || dimensions > 4096) {
    return {
      success: false,
      message: 'Vector dimensions must be an integer between 1 and 4096.',
    };
  }

  try {
    // 1. Modify column to native VECTOR(dimensions)
    await prisma.$executeRawUnsafe(`
      ALTER TABLE KnowledgeChunk 
      MODIFY COLUMN embedding VECTOR(${dimensions});
    `);

    // 2. Set TiFlash replica (required for TiDB Serverless HNSW vector index)
    await prisma.$executeRawUnsafe(`
      ALTER TABLE KnowledgeChunk SET TIFLASH REPLICA 1;
    `);

    // 3. Create HNSW Vector Index on KnowledgeChunk
    await prisma.$executeRawUnsafe(`
      CREATE VECTOR INDEX IF NOT EXISTS idx_kc_vector_cosine 
      ON KnowledgeChunk ((VEC_COSINE_DISTANCE(embedding))) 
      USING HNSW;
    `);

    return {
      success: true,
      message: `Successfully initialized TiDB VECTOR(${dimensions}) column and HNSW index on KnowledgeChunk`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: `Failed to initialize TiDB vector table: ${error?.message || error}`,
    };
  }
}

/**
 * Fetches vector index stats for a business or the entire database.
 */
export async function getVectorStats(
  prisma: PrismaClient,
  businessId?: string
): Promise<{ totalChunks: number; chunksWithEmbeddings: number }> {
  const where = businessId ? { businessId } : {};

  const totalChunks = await prisma.knowledgeChunk.count({ where });
  const chunksWithEmbeddings = await prisma.knowledgeChunk.count({
    where: {
      ...where,
      embedding: { not: null },
    },
  });

  return {
    totalChunks,
    chunksWithEmbeddings,
  };
}
