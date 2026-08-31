import 'server-only';

import type {
  AiMessage, AiProvider, AiRequest, AiStreamEvent, AiTool, AiToolCall,
} from '@/lib/ai/types';
import { connectionFailure, failureFrom, readSSE } from '@/lib/ai/providers/sse';

/**
 * Google Gemini — the primary provider.
 *
 * Speaks the Generative Language REST API directly (`:streamGenerateContent`
 * with `alt=sse`). Two details differ from the OpenAI-shaped world and are
 * handled here rather than leaking into the loop:
 *
 *   - Gemini calls the assistant role "model", and tool results are sent back
 *     as a *user* turn containing `functionResponse` parts.
 *   - Function calls carry no id, so one is synthesised. The loop needs ids to
 *     pair results with calls; Gemini pairs them by name and order instead, and
 *     the adapter preserves that order.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export const GEMINI_DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
export const GEMINI_REASONING_MODEL = process.env.GEMINI_REASONING_MODEL || 'gemini-2.5-pro';

/**
 * Gemini rejects the JSON Schema keywords it does not implement, so the schema
 * is narrowed to the subset it accepts. Dropping `additionalProperties` is safe
 * here: every tool validates its own inputs again on the server, and unknown
 * keys are ignored rather than trusted.
 */
export function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== 'object') return schema;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === 'additionalProperties' || key === 'strict' || key === '$schema') continue;
    out[key] = key === 'properties' && value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, toGeminiSchema(v)]),
        )
      : toGeminiSchema(value);
  }
  return out;
}

export function toGeminiTools(tools: AiTool[]) {
  if (!tools.length) return undefined;
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: toGeminiSchema(tool.parameters),
      })),
    },
  ];
}

export function toGeminiContents(messages: AiMessage[]) {
  return messages.map((message) => {
    if (message.role === 'tool') {
      return {
        role: 'user',
        parts: message.results.map((result) => ({
          functionResponse: {
            name: result.name,
            // The API wants an object; tool output is a JSON string, so it is
            // wrapped rather than re-parsed — a tool that returned invalid JSON
            // should not take the whole conversation down.
            response: { result: result.content },
          },
        })),
      };
    }

    if (message.role === 'assistant' && message.toolCalls?.length) {
      const parts: unknown[] = [];
      if (message.content.trim()) parts.push({ text: message.content });
      for (const call of message.toolCalls) {
        parts.push({ functionCall: { name: call.name, args: call.arguments } });
      }
      return { role: 'model', parts };
    }

    return {
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    };
  });
}

interface GeminiChunk {
  candidates?: {
    content?: { parts?: { text?: string; functionCall?: { name: string; args?: unknown } }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
}

export function createGeminiProvider(apiKey: string, model: string): AiProvider {
  return {
    id: 'gemini',
    label: 'Google Gemini',
    model,

    async *stream(request: AiRequest): AsyncGenerator<AiStreamEvent> {
      const body = {
        systemInstruction: { parts: [{ text: request.system }] },
        contents: toGeminiContents(request.messages),
        tools: toGeminiTools(request.tools),
        generationConfig: {
          maxOutputTokens: request.maxOutputTokens,
          // Commerce answers should be steady rather than inventive. The
          // grounding comes from tools; creativity here only risks drift.
          temperature: request.effort === 'low' ? 0.3 : 0.5,
        },
        // The marketplace's own prompt rules are stricter than any of these,
        // and over-blocking a legitimate product question is its own failure.
        safetySettings: [
          'HARM_CATEGORY_HARASSMENT',
          'HARM_CATEGORY_HATE_SPEECH',
          'HARM_CATEGORY_SEXUALLY_EXPLICIT',
          'HARM_CATEGORY_DANGEROUS_CONTENT',
        ].map((category) => ({ category, threshold: 'BLOCK_ONLY_HIGH' })),
      };

      let response: Response;
      try {
        response = await fetch(
          `${ENDPOINT}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(body),
            signal: request.signal,
          },
        );
      } catch (error) {
        throw connectionFailure(error, 'gemini');
      }

      if (!response.ok) throw await failureFrom(response, 'gemini');

      const calls: AiToolCall[] = [];
      let finish: string | undefined;

      for await (const raw of readSSE(response, 'gemini')) {
        const chunk = raw as GeminiChunk;
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) finish = candidate.finishReason;

        for (const part of candidate?.content?.parts ?? []) {
          if (typeof part.text === 'string' && part.text) {
            yield { type: 'text', value: part.text };
          }
          if (part.functionCall?.name) {
            calls.push({
              id: `gemini-${calls.length}-${part.functionCall.name}`,
              name: part.functionCall.name,
              arguments: (part.functionCall.args ?? {}) as Record<string, unknown>,
            });
          }
        }
      }

      if (calls.length) {
        yield { type: 'tool_calls', calls };
        yield { type: 'end', reason: 'tool_calls' };
        return;
      }

      yield {
        type: 'end',
        reason: finish === 'MAX_TOKENS' ? 'length' : finish === 'STOP' ? 'stop' : 'other',
      };
    },
  };
}
