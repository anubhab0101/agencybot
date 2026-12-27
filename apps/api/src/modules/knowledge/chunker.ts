export interface TextChunk {
  content: string;
  chunkIndex: number;
  tokenCount: number;
}

export interface ChunkerOptions {
  targetTokens?: number;  // Default 500 tokens
  overlapTokens?: number; // Default 50 tokens
  charsPerToken?: number; // Default ~4 characters per token
}

/**
 * Text Chunker that splits text into ~500-token chunks with 50-token overlap,
 * respecting paragraph, sentence, and word boundaries.
 */
export class TextChunker {
  private readonly targetChars: number;
  private readonly overlapChars: number;
  private readonly charsPerToken: number;

  constructor(options: ChunkerOptions = {}) {
    const targetTokens = options.targetTokens ?? 500;
    const overlapTokens = options.overlapTokens ?? 50;
    this.charsPerToken = options.charsPerToken ?? 4;

    this.targetChars = targetTokens * this.charsPerToken;
    this.overlapChars = overlapTokens * this.charsPerToken;
  }

  /**
   * Approximate token count based on standard English/multilingual heuristics
   */
  estimateTokenCount(text: string): number {
    return Math.ceil(text.length / this.charsPerToken);
  }

  /**
   * Splits a long document or knowledge entry into overlapping chunks
   */
  chunkText(text: string): TextChunk[] {
    const trimmed = text.trim();
    if (!trimmed) {
      return [];
    }

    // If document is short enough to fit in a single chunk
    if (trimmed.length <= this.targetChars) {
      return [
        {
          content: trimmed,
          chunkIndex: 0,
          tokenCount: this.estimateTokenCount(trimmed),
        },
      ];
    }

    const chunks: TextChunk[] = [];
    let startIdx = 0;
    let chunkIndex = 0;

    while (startIdx < trimmed.length) {
      let endIdx = startIdx + this.targetChars;

      if (endIdx >= trimmed.length) {
        // Last chunk
        const chunkContent = trimmed.slice(startIdx).trim();
        if (chunkContent.length > 0) {
          chunks.push({
            content: chunkContent,
            chunkIndex: chunkIndex++,
            tokenCount: this.estimateTokenCount(chunkContent),
          });
        }
        break;
      }

      // Try to find a clean break point (paragraph break, sentence end, or word break)
      const windowStart = Math.max(startIdx, endIdx - Math.floor(this.overlapChars * 1.5));
      const windowSlice = trimmed.slice(windowStart, endIdx);

      let breakOffset = -1;

      // 1. Check for double newline (paragraph boundary)
      const paragraphBreak = windowSlice.lastIndexOf('\n\n');
      if (paragraphBreak !== -1) {
        breakOffset = windowStart + paragraphBreak + 2;
      }

      // 2. Check for sentence end (". ", "! ", "? ")
      if (breakOffset === -1) {
        const sentenceMatch = windowSlice.match(/[.!?]\s+(?=[A-Z0-9])/g);
        if (sentenceMatch) {
          const lastMatch = windowSlice.lastIndexOf(sentenceMatch[sentenceMatch.length - 1]!);
          if (lastMatch !== -1) {
            breakOffset = windowStart + lastMatch + 2;
          }
        }
      }

      // 3. Check for single newline
      if (breakOffset === -1) {
        const lineBreak = windowSlice.lastIndexOf('\n');
        if (lineBreak !== -1) {
          breakOffset = windowStart + lineBreak + 1;
        }
      }

      // 4. Check for space (word boundary)
      if (breakOffset === -1) {
        const spaceBreak = windowSlice.lastIndexOf(' ');
        if (spaceBreak !== -1) {
          breakOffset = windowStart + spaceBreak + 1;
        }
      }

      // Fallback: hard cut
      const actualEnd = breakOffset !== -1 && breakOffset > startIdx ? breakOffset : endIdx;
      const chunkContent = trimmed.slice(startIdx, actualEnd).trim();

      if (chunkContent.length > 0) {
        chunks.push({
          content: chunkContent,
          chunkIndex: chunkIndex++,
          tokenCount: this.estimateTokenCount(chunkContent),
        });
      }

      // Move forward by targetChars minus overlap
      startIdx = Math.max(startIdx + 1, actualEnd - this.overlapChars);
    }

    return chunks;
  }
}
