-- =============================================================================
-- TiDB Vector Search Query Helpers & Examples for AgencyBot RAG Pipeline
-- =============================================================================

-- Example 1: Basic Cosine Distance Vector Search (Native VECTOR column)
-- Given a query embedding vector '[0.012, -0.045, ...]'
SELECT 
    kc.id,
    kc.entryId,
    kc.businessId,
    kc.chunkIndex,
    kc.content,
    VEC_COSINE_DISTANCE(kc.embedding, '[0.012, -0.045, 0.089]') AS distance,
    (1 - VEC_COSINE_DISTANCE(kc.embedding, '[0.012, -0.045, 0.089]')) AS similarity_score,
    ke.title AS entryTitle,
    ke.type AS entryType
FROM KnowledgeChunk kc
INNER JOIN KnowledgeEntry ke ON kc.entryId = ke.id
WHERE kc.businessId = 'business-uuid-here'
  AND ke.isActive = TRUE
  AND kc.embedding IS NOT NULL
HAVING distance < 0.40  -- Cosine similarity > 0.60
ORDER BY distance ASC
LIMIT 5;

-- Example 2: Vector Search using VEC_FROM_TEXT (Fallback when embedding is stored as TEXT)
SELECT 
    kc.id,
    kc.entryId,
    kc.businessId,
    kc.chunkIndex,
    kc.content,
    VEC_COSINE_DISTANCE(VEC_FROM_TEXT(kc.embedding), VEC_FROM_TEXT('[0.012, -0.045, 0.089]')) AS distance,
    ke.title AS entryTitle
FROM KnowledgeChunk kc
INNER JOIN KnowledgeEntry ke ON kc.entryId = ke.id
WHERE kc.businessId = 'business-uuid-here'
  AND ke.isActive = TRUE
ORDER BY distance ASC
LIMIT 5;

-- Example 3: Filtered Hybrid Search (Scoped to business and category with relevance threshold)
SELECT 
    kc.id,
    kc.entryId,
    kc.chunkIndex,
    kc.content,
    ke.title AS entryTitle,
    ke.type AS entryType,
    cat.name AS categoryName,
    VEC_COSINE_DISTANCE(kc.embedding, ?) AS distance
FROM KnowledgeChunk kc
INNER JOIN KnowledgeEntry ke ON kc.entryId = ke.id
LEFT JOIN KnowledgeCategory cat ON ke.categoryId = cat.id
WHERE kc.businessId = ?
  AND ke.isActive = TRUE
  AND (ke.categoryId = ? OR ? IS NULL)
  AND (ke.type = ? OR ? IS NULL)
HAVING distance <= 0.35
ORDER BY distance ASC
LIMIT 5;

-- Example 4: Diagnostic Utilities
-- Check dimensions of stored embeddings
SELECT id, chunkIndex, VEC_DIMS(embedding) AS dimension 
FROM KnowledgeChunk 
WHERE embedding IS NOT NULL 
LIMIT 5;

-- Inspect vector as string
SELECT id, chunkIndex, VEC_AS_TEXT(embedding) AS vectorString 
FROM KnowledgeChunk 
LIMIT 2;

-- Check execution plan with EXPLAIN to verify HNSW vector index usage
EXPLAIN SELECT kc.id, VEC_COSINE_DISTANCE(kc.embedding, '[0.1, 0.2, 0.3]') AS distance 
FROM KnowledgeChunk kc 
ORDER BY distance ASC 
LIMIT 5;
