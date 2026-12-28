import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CreateEntryDto } from './dto/create-entry.dto.js';
import { UpdateEntryDto } from './dto/update-entry.dto.js';
import { QueryKnowledgeDto } from './dto/query-knowledge.dto.js';
import { TextChunker } from './chunker.js';
import { NemotronClient } from '@agencybot/ai-engine';

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);
  private readonly chunker = new TextChunker({ targetTokens: 500, overlapTokens: 50 });
  private readonly nemotron = new NemotronClient();

  constructor(private readonly prisma: PrismaService) {}

  // ==========================================
  // CATEGORIES CRUD
  // ==========================================

  async createCategory(businessId: string, dto: CreateCategoryDto) {
    const slug =
      dto.slug ||
      dto.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');

    const existing = await this.prisma.knowledgeCategory.findUnique({
      where: {
        businessId_slug: {
          businessId,
          slug,
        },
      },
    });

    if (existing) {
      throw new BadRequestException(
        `Category with slug "${slug}" already exists for this business`
      );
    }

    return this.prisma.knowledgeCategory.create({
      data: {
        businessId,
        name: dto.name,
        slug,
        description: dto.description,
      },
    });
  }

  async getCategories(businessId: string) {
    return this.prisma.knowledgeCategory.findMany({
      where: { businessId },
      include: {
        _count: {
          select: { entries: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async getCategoryById(businessId: string, categoryId: string) {
    const category = await this.prisma.knowledgeCategory.findFirst({
      where: { id: categoryId, businessId },
      include: {
        entries: {
          select: {
            id: true,
            title: true,
            sourceType: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!category) {
      throw new NotFoundException(`Category ${categoryId} not found`);
    }

    return category;
  }

  async updateCategory(
    businessId: string,
    categoryId: string,
    dto: UpdateCategoryDto
  ) {
    await this.getCategoryById(businessId, categoryId);

    return this.prisma.knowledgeCategory.update({
      where: { id: categoryId },
      data: {
        name: dto.name,
        slug: dto.slug,
        description: dto.description,
      },
    });
  }

  async deleteCategory(businessId: string, categoryId: string) {
    await this.getCategoryById(businessId, categoryId);
    return this.prisma.knowledgeCategory.delete({
      where: { id: categoryId },
    });
  }

  // ==========================================
  // ENTRIES CRUD & EMBEDDING PIPELINE
  // ==========================================

  async createEntry(businessId: string, dto: CreateEntryDto) {
    if (dto.categoryId) {
      await this.getCategoryById(businessId, dto.categoryId);
    }

    // 1. Create base knowledge entry
    const entry = await this.prisma.knowledgeEntry.create({
      data: {
        businessId,
        categoryId: dto.categoryId || null,
        title: dto.title,
        content: dto.content,
        sourceType: dto.sourceType || 'MANUAL',
        type: dto.type || 'GENERAL',
        isActive: dto.isActive ?? true,
        metadata: dto.metadata ? (dto.metadata as any) : undefined,
      },
    });

    // 2. Split into ~500-token chunks with 50-token overlap
    const chunks = this.chunker.chunkText(dto.content);
    this.logger.log(
      `Chunked entry "${dto.title}" (${entry.id}) into ${chunks.length} chunks.`
    );

    // 3. Process embeddings in batches via Nemotron API and persist to TiDB KnowledgeChunk
    await this.indexChunks(businessId, entry.id, chunks, dto.title);

    return this.getEntryById(businessId, entry.id);
  }

  async getEntries(businessId: string, query: QueryKnowledgeDto) {
    const whereClause: any = { businessId };

    if (query.categoryId) {
      whereClause.categoryId = query.categoryId;
    }

    if (query.search) {
      whereClause.OR = [
        { title: { contains: query.search } },
        { content: { contains: query.search } },
      ];
    }

    const [entries, total] = await Promise.all([
      this.prisma.knowledgeEntry.findMany({
        where: whereClause,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          _count: { select: { chunks: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: query.limit || 20,
        skip: query.offset || 0,
      }),
      this.prisma.knowledgeEntry.count({ where: whereClause }),
    ]);

    return {
      entries,
      total,
      limit: query.limit || 20,
      offset: query.offset || 0,
    };
  }

  async getEntryById(businessId: string, entryId: string) {
    const entry = await this.prisma.knowledgeEntry.findFirst({
      where: { id: entryId, businessId },
      include: {
        category: true,
        chunks: {
          select: {
            id: true,
            chunkIndex: true,
            content: true,
            tokenCount: true,
            createdAt: true,
          },
          orderBy: { chunkIndex: 'asc' },
        },
      },
    });

    if (!entry) {
      throw new NotFoundException(`Knowledge entry ${entryId} not found`);
    }

    return entry;
  }

  async updateEntry(
    businessId: string,
    entryId: string,
    dto: UpdateEntryDto
  ) {
    const currentEntry = await this.getEntryById(businessId, entryId);

    if (dto.categoryId) {
      await this.getCategoryById(businessId, dto.categoryId);
    }
    if (dto.content !== undefined && !dto.content.trim()) {
      throw new BadRequestException('Knowledge entry content cannot be empty');
    }

    const nextTitle = dto.title ?? currentEntry.title;
    const nextContent = dto.content ?? currentEntry.content;
    const needsReindex = nextContent !== currentEntry.content || nextTitle !== currentEntry.title;
    const currentMetadata = (currentEntry.metadata as Record<string, unknown>) || {};
    const nextMetadata = dto.metadata === undefined
      ? currentMetadata
      : { ...currentMetadata, ...(dto.metadata as Record<string, unknown>) };

    const entryData = {
      title: dto.title,
      content: dto.content,
      categoryId: dto.categoryId,
      sourceType: dto.sourceType,
      type: dto.type,
      isActive: dto.isActive,
    };

    if (!needsReindex) {
      await this.prisma.knowledgeEntry.update({
        where: { id: entryId },
        data: {
          ...entryData,
          metadata: dto.metadata === undefined ? undefined : (nextMetadata as any),
        },
      });
      return this.getEntryById(businessId, entryId);
    }

    // Prepare replacement chunks; fall back to unembedded text chunks if embedding provider fails.
    const chunks = this.chunker.chunkText(nextContent);
    const { chunkRows, indexingStatus } = await this.buildChunksWithFallback(
      businessId,
      entryId,
      chunks,
      nextTitle,
    );
    await this.prisma.$transaction(async (transaction) => {
      await transaction.knowledgeEntry.update({
        where: { id: entryId },
        data: {
          ...entryData,
          metadata: { ...nextMetadata, indexingStatus } as any,
        },
      });
      await transaction.knowledgeChunk.deleteMany({ where: { entryId, businessId } });
      if (chunkRows.length > 0) {
        await transaction.knowledgeChunk.createMany({ data: chunkRows });
      }
    });

    return this.getEntryById(businessId, entryId);
  }

  async deleteEntry(businessId: string, entryId: string) {
    await this.getEntryById(businessId, entryId);

    // Delete associated chunks first
    await this.prisma.knowledgeChunk.deleteMany({
      where: { entryId },
    });

    return this.prisma.knowledgeEntry.delete({
      where: { id: entryId },
    });
  }

  /**
   * Re-indexes embeddings for a given knowledge entry
   */
  async reindexEntry(businessId: string, entryId: string) {
    const entry = await this.prisma.knowledgeEntry.findFirst({
      where: { id: entryId, businessId },
    });

    if (!entry) {
      throw new NotFoundException(`Entry ${entryId} not found for re-indexing`);
    }

    const chunks = this.chunker.chunkText(entry.content);
    const { chunkRows, indexingStatus } = await this.buildChunksWithFallback(
      businessId,
      entry.id,
      chunks,
      entry.title,
    );
    const metadata = (entry.metadata as Record<string, unknown>) || {};

    await this.prisma.$transaction(async (transaction) => {
      await transaction.knowledgeChunk.deleteMany({ where: { entryId, businessId } });
      if (chunkRows.length > 0) {
        await transaction.knowledgeChunk.createMany({ data: chunkRows });
      }
      await transaction.knowledgeEntry.update({
        where: { id: entryId },
        data: {
          metadata: { ...metadata, indexingStatus } as any,
        },
      });
    });

    return { success: true, chunksCount: chunks.length, indexingStatus };
  }

  private async prepareIndexedChunks(
    businessId: string,
    entryId: string,
    chunks: Array<{ content: string; chunkIndex: number; tokenCount: number }>,
    entryTitle: string,
  ) {
    if (chunks.length === 0) return [];

    try {
      const result = await this.nemotron.generateEmbedding(
        chunks.map((chunk) => `${entryTitle}\n\n${chunk.content}`),
      );
      const embeddings = Array.isArray(result) && Array.isArray(result[0])
        ? result as number[][]
        : Array.isArray(result) && typeof result[0] === 'number'
          ? [result as number[]]
          : [];

      if (embeddings.length !== chunks.length || embeddings.some((vector) =>
        !Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))
      )) {
        throw new Error('AI provider returned an incomplete or invalid embedding response');
      }

      return chunks.map((chunk, index) => ({
        businessId,
        entryId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
        embedding: JSON.stringify(embeddings[index]),
        metadata: {
          title: entryTitle,
          indexedAt: new Date().toISOString(),
        },
      }));
    } catch {
      this.logger.error(`Failed to generate embeddings for knowledge entry ${entryId}.`);
      throw new ServiceUnavailableException(
        'Knowledge indexing failed. Existing indexed data was retained; retry after restoring the AI provider.',
      );
    }
  }

  private async buildChunksWithFallback(
    businessId: string,
    entryId: string,
    chunks: Array<{ content: string; chunkIndex: number; tokenCount: number }>,
    entryTitle: string,
  ): Promise<{ chunkRows: Prisma.KnowledgeChunkCreateManyInput[]; indexingStatus: 'READY' | 'PENDING' }> {
    try {
      const chunkRows = await this.prepareIndexedChunks(businessId, entryId, chunks, entryTitle);
      return { chunkRows, indexingStatus: 'READY' };
    } catch {
      this.logger.warn(
        `Embedding provider unavailable for entry ${entryId}; saving ${chunks.length} text chunks with PENDING vector status so AI can still read them.`,
      );
      const chunkRows = chunks.map((chunk) => ({
        businessId,
        entryId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
        embedding: null,
        metadata: {
          title: entryTitle,
          indexingStatus: 'PENDING',
        },
      }));
      return { chunkRows, indexingStatus: 'PENDING' };
    }
  }

  /** Generates embeddings when available; falls back to storing unembedded text chunks so KB stays usable. */
  private async indexChunks(
    businessId: string,
    entryId: string,
    chunks: Array<{ content: string; chunkIndex: number; tokenCount: number }>,
    entryTitle: string,
  ) {
    const { chunkRows, indexingStatus } = await this.buildChunksWithFallback(
      businessId,
      entryId,
      chunks,
      entryTitle,
    );

    const entry = await this.prisma.knowledgeEntry.findFirst({
      where: { id: entryId, businessId },
      select: { metadata: true },
    });
    const metadata = (entry?.metadata as Record<string, unknown>) || {};

    await this.prisma.$transaction(async (transaction) => {
      if (chunkRows.length > 0) {
        await transaction.knowledgeChunk.createMany({ data: chunkRows });
      }
      await transaction.knowledgeEntry.update({
        where: { id: entryId },
        data: {
          metadata: { ...metadata, indexingStatus } as any,
        },
      });
    });

    this.logger.log(
      `Saved ${chunks.length} chunks into TiDB for entry ${entryId} (status=${indexingStatus}).`,
    );
  }
}
