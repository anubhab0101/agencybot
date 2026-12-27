import type { KnowledgeType } from '../constants/index.js';

export interface KnowledgeCategory {
  id: string;
  businessId: string;
  name: string;
  slug: string;
  description?: string;
  parentId?: string;
  sortOrder: number;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface KnowledgeEntry {
  id: string;
  businessId: string;
  categoryId?: string;
  category?: KnowledgeCategory;
  title: string;
  content: string;
  type: KnowledgeType;
  tags: string[];
  isActive: boolean;
  metadata?: Record<string, unknown>;
  embeddingModel?: string;
  chunkCount: number;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface KnowledgeChunk {
  id: string;
  entryId: string;
  businessId: string;
  chunkIndex: number;
  content: string;
  tokenCount: number;
  embedding?: number[];
  metadata?: Record<string, unknown>;
  createdAt: string | Date;
}

export interface KnowledgeSearchResult {
  chunk: KnowledgeChunk;
  entry?: KnowledgeEntry;
  score: number;
}

export interface KnowledgeQuery {
  query: string;
  businessId: string;
  limit?: number;
  minScore?: number;
  types?: KnowledgeType[];
  categoryId?: string;
}

export interface CreateKnowledgeInput {
  businessId: string;
  categoryId?: string;
  title: string;
  content: string;
  type: KnowledgeType;
  tags?: string[];
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}

export interface UpdateKnowledgeInput {
  categoryId?: string;
  title?: string;
  content?: string;
  type?: KnowledgeType;
  tags?: string[];
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}
