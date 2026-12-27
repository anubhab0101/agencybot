import type { LLMProvider } from '../constants/index.js';

export interface ToolParameterProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  description: string;
  enum?: string[];
  items?: {
    type: string;
    description?: string;
    properties?: Record<string, unknown>;
  };
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameterProperty>;
    required?: string[];
  };
}

export interface ToolCallResult {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  output: unknown;
  error?: string;
  isSuccess: boolean;
  executedAt: string | Date;
}

export interface AgentConfig {
  id: string;
  businessId: string;
  name: string;
  model: string;
  provider: LLMProvider;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  topP?: number;
  enabledTools: string[];
  knowledgeSearchLimit: number;
  minRelevanceScore: number;
  fallbackToHuman: boolean;
  handoffConditions?: string[];
  language: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface RAGChunkContext {
  id: string;
  content: string;
  score: number;
  sourceTitle: string;
  sourceType: string;
}

export interface LLMToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: LLMToolCall[];
}

export interface RAGContext {
  relevantChunks: RAGChunkContext[];
  businessProfileSummary: string;
  conversationHistory: LLMMessage[];
  systemPrompt: string;
  availableTools: ToolDefinition[];
}

export interface LLMUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LLMResponse {
  text: string;
  toolCalls?: LLMToolCall[];
  usage?: LLMUsage;
  finishReason?: 'stop' | 'tool_calls' | 'length' | 'error';
}
