import 'server-only';

/**
 * Provider-neutral shapes for the assistant layer.
 *
 * The tools, prompts and agentic loop are written against these types, not
 * against any vendor SDK. Swapping or adding a model provider means writing one
 * adapter in `providers/` — nothing in `tools.ts`, `prompts.ts` or the route
 * handlers changes.
 */

/** A JSON Schema object describing one tool's arguments. */
export interface ToolSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface AiTool {
  name: string;
  description: string;
  parameters: ToolSchema;
}

/** One tool invocation requested by the model. */
export interface AiToolCall {
  /** Provider-assigned id. Gemini has none, so the adapter synthesises one. */
  id: string;
  name: string;
  /** Already parsed. Never string-match a model's arguments. */
  arguments: Record<string, unknown>;
}

export interface AiToolResult {
  id: string;
  name: string;
  /** JSON, as a string. */
  content: string;
}

export type AiMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: AiToolCall[] }
  | { role: 'tool'; results: AiToolResult[] };

/** What a provider streams back for one turn. */
export type AiStreamEvent =
  | { type: 'text'; value: string }
  | { type: 'tool_calls'; calls: AiToolCall[] }
  | { type: 'end'; reason: 'stop' | 'tool_calls' | 'length' | 'other' };

export interface AiRequest {
  system: string;
  messages: AiMessage[];
  tools: AiTool[];
  maxOutputTokens: number;
  /**
   * Chat is latency-sensitive; analytics reasoning is worth more thinking.
   * Adapters map this onto whatever their provider actually exposes.
   */
  effort: 'low' | 'medium' | 'high';
  signal?: AbortSignal;
}

export interface AiProvider {
  /** Shown in logs and in the assistant's transparency panel. */
  readonly id: 'gemini' | 'openrouter';
  readonly label: string;
  readonly model: string;
  stream(request: AiRequest): AsyncGenerator<AiStreamEvent>;
}

/** Raised when no provider has a key configured. */
export class AiNotConfiguredError extends Error {
  constructor() {
    super('The AI assistant is not configured on this deployment.');
    this.name = 'AiNotConfiguredError';
  }
}

/**
 * A provider failed in a way that is worth trying the next provider for:
 * rate limits, overloads, timeouts, 5xx. A bad request is *not* retryable —
 * sending the same malformed thing to a second provider just fails twice.
 */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status: number | null,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}
