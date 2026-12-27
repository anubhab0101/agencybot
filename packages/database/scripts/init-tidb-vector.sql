-- =============================================================================
-- TiDB Cloud Vector Search Initialization Script for AgencyBot
-- =============================================================================
-- This script configures TiDB native Vector Search for KnowledgeChunk embeddings.
-- Run this script against your TiDB Serverless cluster via TiDB Cloud SQL Console
-- or mysql CLI client after running `prisma db push` or initial migration.
-- =============================================================================

USE agencybot;

-- 1. Modify the embedding column in KnowledgeChunk from TEXT to TiDB's native VECTOR type
-- Choose the vector dimension matching your AI embedding model:
--   - 768 dimensions: Google text-embedding-004, Gemini embeddings
--   - 1024 dimensions: NVIDIA nvidia/nv-embedqa-e5-v5 (default for AgencyBot)
--   - 1536 dimensions: OpenAI text-embedding-3-small, text-embedding-ada-002
--   - 3072 dimensions: OpenAI text-embedding-3-large

-- For 1024-dimension embeddings (default for NVIDIA NIM nv-embedqa-e5-v5):
ALTER TABLE KnowledgeChunk
  MODIFY COLUMN embedding VECTOR(1024);

-- Alternatively, for OpenAI 1536 dimensions, uncomment below:
-- ALTER TABLE KnowledgeChunk MODIFY COLUMN embedding VECTOR(1536);

-- 2. Enable TiFlash replica on KnowledgeChunk
-- TiDB Serverless requires at least one TiFlash replica on the table to build and serve HNSW vector indexes.
ALTER TABLE KnowledgeChunk SET TIFLASH REPLICA 1;

-- 3. Build an HNSW (Hierarchical Navigable Small World) Vector Index on KnowledgeChunk
-- This index enables sub-millisecond approximate nearest neighbor (ANN) searches
-- using Cosine Distance: VEC_COSINE_DISTANCE(a, b) = 1 - cosine_similarity(a, b)
CREATE VECTOR INDEX IF NOT EXISTS idx_kc_vector_cosine 
  ON KnowledgeChunk ((VEC_COSINE_DISTANCE(embedding))) 
  USING HNSW;

-- 4. (Optional) Alternative L2 (Euclidean) distance vector index
-- CREATE VECTOR INDEX IF NOT EXISTS idx_kc_vector_l2
--   ON KnowledgeChunk ((VEC_L2_DISTANCE(embedding)))
--   USING HNSW;

-- 5. Verify the vector column and index definition
SHOW CREATE TABLE KnowledgeChunk;

-- 6. Verify TiFlash replica progress
SELECT TABLE_NAME, REPLICA_COUNT, PROGRESS, AVAILABLE 
FROM INFORMATION_SCHEMA.TIFLASH_REPLICA 
WHERE TABLE_NAME = 'KnowledgeChunk';
