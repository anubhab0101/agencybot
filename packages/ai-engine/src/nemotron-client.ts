import OpenAI from 'openai';
import { lookup } from 'node:dns/promises';

export interface NemotronConfig {
  apiKey?: string;
  baseURL?: string;
  textModel?: string;
  vlModel?: string;
  embeddingModel?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | OpenAI.Chat.Completions.ChatCompletionContentPart[];
  name?: string;
  tool_call_id?: string;
  tool_calls?: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[];
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface GenerateTextOptions {
  messages: ChatMessage[];
  model?: string;
  tools?: ToolDefinition[];
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };
  temperature?: number;
  maxTokens?: number;
  topP?: number;
}

export interface GenerateTextResult {
  content: string | null;
  toolCalls?: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[];
  finishReason: string | null;
  rawMessage: OpenAI.Chat.Completions.ChatCompletionMessage;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface AnalyzeImageOptions {
  imageUrl?: string;
  imageBase64?: string;
  mimeType?: string;
  prompt?: string;
  systemPrompt?: string;
  maxTokens?: number;
}

export interface ImageAnalysisResult {
  analysis: string;
  detectedIntent?: string;
  productDetails?: string;
  extractedText?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_IMAGE_URL_LENGTH = 2048;
const MAX_IMAGE_BASE64_LENGTH = 15_000_000;

function isPrivateOrReservedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host === 'metadata'
  ) {
    return true;
  }

  // IPv6 literal checks (loopback, unspecified, link-local, unique-local, IPv4-mapped, multicast)
  if (host.includes(':')) {
    const normalized = host.split('%')[0] || host;
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('::ffff:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      /^fe[89ab]/.test(normalized) ||
      normalized.startsWith('ff') ||
      normalized.startsWith('0:')
    ) {
      return true;
    }
    return false;
  }

  // Reject single-integer or hex IP hostnames
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) {
    return true;
  }

  // IPv4 literal checks
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((part) => Number(part));
    if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
      return true;
    }
    const [a, b] = octets as [number, number, number, number];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return true;
    }
  }

  return false;
}

async function validateSafeImageUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) {
    throw new Error('Invalid imageUrl: URL is empty or exceeds maximum length.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid imageUrl: malformed URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Invalid imageUrl: only HTTPS image URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Invalid imageUrl: embedded credentials are not allowed.');
  }

  if (isPrivateOrReservedHost(parsed.hostname)) {
    throw new Error('Invalid imageUrl: private, loopback, or reserved hosts are not allowed.');
  }

  try {
    const resolvedAddresses = await lookup(parsed.hostname, { all: true, verbatim: true });
    if (!resolvedAddresses.length || resolvedAddresses.some((address) => isPrivateOrReservedHost(address.address))) {
      throw new Error('Invalid imageUrl: host resolves to a private, loopback, or reserved address.');
    }
  } catch (error) {
    if ((error as Error).message.startsWith('Invalid imageUrl:')) throw error;
    throw new Error('Invalid imageUrl: host could not be resolved safely.');
  }

  return parsed.toString();
}

function buildValidatedImageDataUrl(imageBase64: string, mimeType: string): string {
  const trimmed = imageBase64.trim();
  let resolvedMime = mimeType.trim().toLowerCase();
  if (resolvedMime === 'image/jpg') {
    resolvedMime = 'image/jpeg';
  }

  let payload = trimmed;
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      throw new Error('Invalid imageBase64: unsupported data URL format or MIME type.');
    }
    resolvedMime = match[1]!.toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1]!.toLowerCase();
    payload = match[2]!;
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(resolvedMime)) {
    throw new Error(`Invalid image MIME type: ${resolvedMime}. Allowed: jpeg, png, webp, gif.`);
  }

  const cleanBase64 = payload.replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length > MAX_IMAGE_BASE64_LENGTH) {
    throw new Error('Invalid imageBase64: empty payload or exceeds maximum size.');
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    throw new Error('Invalid imageBase64: payload is not valid base64.');
  }

  return `data:${resolvedMime};base64,${cleanBase64}`;
}

export class NemotronClient {
  private readonly client: OpenAI | null;
  private readonly hasApiKey: boolean;
  public readonly textModel: string;
  public readonly fastModel: string;
  public readonly smartModel: string;
  public readonly vlModel: string;
  public readonly embeddingModel: string;

  constructor(config: NemotronConfig = {}) {
    const apiKey = (config.apiKey ?? process.env.NVIDIA_API_KEY ?? '').trim();
    this.hasApiKey = apiKey.length > 0 && apiKey !== 'nvapi-dummy-key';
    if (!this.hasApiKey) {
      console.warn(
        '[NemotronClient] NVIDIA_API_KEY is not defined. Ensure it is set before invoking LLM calls.'
      );
    }

    const baseURL =
      config.baseURL ||
      process.env.NVIDIA_BASE_URL ||
      'https://integrate.api.nvidia.com/v1';

    this.textModel =
      config.textModel ||
      process.env.NVIDIA_CHAT_MODEL ||
      'nvidia/nemotron-3.5-lightning-30b-a3b';

    this.fastModel =
      process.env.NVIDIA_FAST_MODEL ||
      this.textModel;

    this.smartModel =
      process.env.NVIDIA_SMART_MODEL ||
      'nvidia/nemotron-3.5-super-vl-120b-a12b';

    this.vlModel =
      config.vlModel ||
      process.env.NVIDIA_VL_MODEL ||
      'nvidia/nemotron-3.5-super-vl-120b-a12b';

    this.embeddingModel =
      config.embeddingModel ||
      process.env.NVIDIA_EMBEDDING_MODEL ||
      'nvidia/nemotron-3.5-embed-1b';

    this.client = this.hasApiKey
      ? new OpenAI({
          apiKey,
          baseURL,
          maxRetries: 3,
          timeout: 45000,
        })
      : null;
  }

  private getClient(): OpenAI {
    if (!this.hasApiKey || !this.client) {
      const error = new Error(
        'NVIDIA_API_KEY is not configured. Set a valid NVIDIA_API_KEY before calling NemotronClient.'
      ) as Error & { code?: string };
      error.code = 'configuration_error';
      throw error;
    }
    return this.client;
  }

  /**
   * Helper to execute API calls with exponential backoff on transient errors (429, 5xx, timeouts)
   */
  private async executeWithRetry<T>(
    operationName: string,
    operation: () => Promise<T>,
    maxRetries = 3
  ): Promise<T> {
    let attempt = 0;
    let delay = 1000;

    while (attempt < maxRetries) {
      try {
        return await operation();
      } catch (err: any) {
        attempt++;
        const status = err?.status || err?.response?.status;
        const isRateLimit = status === 429;
        const isServerError = status >= 500 && status <= 599;
        const isNetworkError =
          err?.code === 'ECONNRESET' ||
          err?.code === 'ETIMEDOUT' ||
          err?.name === 'APIConnectionTimeoutError' ||
          err?.name === 'APIConnectionError';

        // Non-retryable errors (e.g. 401 Unauthorized, 400 Bad Request, 403 Forbidden)
        if (!isRateLimit && !isServerError && !isNetworkError) {
          console.error(
            `[NemotronClient] Non-retryable error during ${operationName} (HTTP ${status}):`,
            err?.message || err
          );
          throw err;
        }

        if (attempt >= maxRetries) {
          console.error(
            `[NemotronClient] Exhausted all ${maxRetries} retries for ${operationName}:`,
            err?.message || err
          );
          throw err;
        }

        const jitter = Math.floor(Math.random() * 500);
        const waitTime = delay + jitter;
        console.warn(
          `[NemotronClient] Transient error during ${operationName} (attempt ${attempt}/${maxRetries}, HTTP ${status || 'NET'}). Retrying in ${waitTime}ms...`
        );

        await new Promise((resolve) => setTimeout(resolve, waitTime));
        delay *= 2; // Exponential backoff
      }
    }

    throw new Error(`[NemotronClient] Unexpected loop termination in ${operationName}`);
  }

  /**
   * Generate text response with optional tool calling using Nemotron 3.5 Super
   */
  async generateTextResponse(
    options: GenerateTextOptions
  ): Promise<GenerateTextResult> {
    const client = this.getClient();
    return this.executeWithRetry('generateTextResponse', async () => {
      const {
        messages,
        model,
        tools,
        toolChoice = 'auto',
        temperature = 0.3,
        maxTokens = 2048,
        topP = 0.95,
      } = options;
      const targetModel = model || this.textModel;

      const completionParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
        model: targetModel,
        messages: messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
        temperature,
        max_tokens: maxTokens,
        top_p: topP,
        // Disable internal reasoning mode on Nemotron 3.5 so chat replies return fast direct content.
        ...(targetModel.includes('nemotron-3.5')
          ? { chat_template_kwargs: { enable_thinking: false } }
          : {}),
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;

      if (tools && tools.length > 0) {
        completionParams.tools = tools;
        completionParams.tool_choice = toolChoice;
      }

      const response = await client.chat.completions.create(completionParams);
      const choice = response.choices[0];

      if (!choice) {
        throw new Error('Nemotron API returned an empty choices list');
      }

      return {
        content: choice.message.content,
        toolCalls: choice.message.tool_calls,
        finishReason: choice.finish_reason,
        rawMessage: choice.message,
        usage: response.usage
          ? {
              promptTokens: response.usage.prompt_tokens,
              completionTokens: response.usage.completion_tokens,
              totalTokens: response.usage.total_tokens,
            }
          : undefined,
      };
    });
  }

  /**
   * Analyze customer images (product photos, inquiries, receipts, damaged items)
   * using Nemotron 3.5 Super VL
   */
  async analyzeImage(
    options: AnalyzeImageOptions
  ): Promise<ImageAnalysisResult> {
    const client = this.getClient();
    return this.executeWithRetry('analyzeImage', async () => {
      const {
        imageUrl,
        imageBase64,
        mimeType = 'image/jpeg',
        prompt = 'Analyze this customer image. Identify any products, items, questions, or issues depicted. Summarize the user intent and key details.',
        systemPrompt = 'You are a multimodal business assistant specialized in analyzing customer-provided images, products, storefronts, and service issues with extreme accuracy.',
        maxTokens = 1024,
      } = options;

      let imageSrc: string;
      if (imageUrl) {
        imageSrc = await validateSafeImageUrl(imageUrl);
      } else if (imageBase64) {
        imageSrc = buildValidatedImageDataUrl(imageBase64, mimeType);
      } else {
        throw new Error('Either imageUrl or imageBase64 must be provided for image analysis.');
      }

      const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        {
          role: 'system',
          content: systemPrompt,
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: prompt,
            },
            {
              type: 'image_url',
              image_url: {
                url: imageSrc,
              },
            },
          ],
        },
      ];

      const response = await client.chat.completions.create({
        model: this.vlModel,
        messages,
        max_tokens: maxTokens,
        temperature: 0.2,
      });

      const choice = response.choices[0];
      const textContent = choice?.message?.content || '';

      return {
        analysis: textContent,
        usage: response.usage
          ? {
              promptTokens: response.usage.prompt_tokens,
              completionTokens: response.usage.completion_tokens,
              totalTokens: response.usage.total_tokens,
            }
          : undefined,
      };
    });
  }

  /**
   * Generate vector embeddings via Google Gemini REST API (free tier, zero extra SDK deps).
   */
  private async generateGeminiEmbeddings(
    sanitizedInputs: string[],
    apiKey: string,
  ): Promise<number[][]> {
    const model = (
      process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001'
    )
      .trim()
      .replace(/^models\//, '');
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        requests: sanitizedInputs.map((text) => ({
          model: `models/${model}`,
          content: {
            parts: [{ text }],
          },
        })),
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      const error = new Error(
        `Gemini embedding failed (HTTP ${response.status}): ${errText.slice(0, 200)}`,
      ) as Error & { status?: number };
      error.status = response.status;
      throw error;
    }

    const data = (await response.json()) as {
      embeddings?: Array<{ values?: number[] }>;
    };
    const vectors = (data.embeddings || [])
      .map((item) => item.values)
      .filter((v): v is number[] => Array.isArray(v) && v.length > 0);

    if (vectors.length !== sanitizedInputs.length) {
      throw new Error('Gemini embedding API returned an incomplete embedding list');
    }
    return vectors;
  }

  /**
   * Generate vector embeddings for RAG indexing and similarity queries.
   * Prefers Google Gemini free embeddings when GEMINI_API_KEY is set (keeps vector
   * dimensions consistent across indexing and queries while NVIDIA embed models are degraded).
   */
  async generateEmbedding(input: string | string[]): Promise<number[] | number[][]> {
    const inputs = Array.isArray(input) ? input : [input];
    const sanitizedInputs = inputs.map((t) => t.trim().replace(/\n+/g, ' '));
    const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
    const preferredProvider = (process.env.EMBEDDING_PROVIDER || '').trim().toLowerCase();

    if (geminiApiKey && preferredProvider !== 'nvidia') {
      const vectors = await this.executeWithRetry('generateGeminiEmbeddings', () =>
        this.generateGeminiEmbeddings(sanitizedInputs, geminiApiKey),
      );
      return Array.isArray(input) ? vectors : vectors[0]!;
    }

    try {
      const client = this.getClient();
      return await this.executeWithRetry('generateEmbedding', async () => {
        const response = await client.embeddings.create({
          model: this.embeddingModel,
          input: sanitizedInputs,
          encoding_format: 'float',
        });

        if (!response.data || response.data.length === 0) {
          throw new Error('Failed to generate embeddings: empty response from NVIDIA API');
        }

        const embeddings = response.data.map((item) => item.embedding);
        return Array.isArray(input) ? embeddings : embeddings[0]!;
      });
    } catch (nvidiaError) {
      if (geminiApiKey) {
        console.warn(
          '[NemotronClient] NVIDIA embeddings failed; falling back to Google Gemini free embeddings.',
        );
        const vectors = await this.executeWithRetry('generateGeminiEmbeddings', () =>
          this.generateGeminiEmbeddings(sanitizedInputs, geminiApiKey),
        );
        return Array.isArray(input) ? vectors : vectors[0]!;
      }
      throw nvidiaError;
    }
  }
}
