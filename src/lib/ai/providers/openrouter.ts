import 'server-only';

import type {
  AiMessage, AiProvider, AiRequest, AiStreamEvent, AiTool, AiToolCall,
} from '@/lib/ai/types';
import { siteConfig } from '@/lib/config/site';
import { connectionFailure, failureFrom, readSSE } from '@/lib/ai/providers/sse';

/**
 * OpenRouter — the backup provider.
 *
 * Speaks the OpenAI chat-completions shape, which OpenRouter exposes across
 * every model it routes to. That is precisely why it is the fallback: if Google
 * is rate-limiting, down, or the key has expired, the same conversation can be
 * replayed somewhere else without the loop knowing anything changed.
 *
 * The default routes to Gemini again through a different path, so a failover
 * changes the road and not the destination — answers stay consistent in tone
 * and capability. Set `OPENROUTER_MODEL` to route elsewhere.
 */

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export const OPENROUTER_DEFAULT_MODEL =
  process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash';

export function toOpenAiTools(tools: AiTool[]) {
  if (!tools.length) return undefined;
  return tools.map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

export function toOpenAiMessages(system: string, messages: AiMessage[]) {
  const out: Record<string, unknown>[] = [{ role: 'system', content: system }];

  for (const message of messages) {
    if (message.role === 'tool') {
      // Each result is its own message in this shape, keyed by call id.
      for (const result of message.results) {
        out.push({ role: 'tool', tool_call_id: result.id, content: result.content });
      }
      continue;
    }

    if (message.role === 'assistant' && message.toolCalls?.length) {
      out.push({
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        })),
      });
      continue;
    }

    out.push({ role: message.role, content: message.content });
  }

  return out;
}

interface OpenAiChunk {
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
    finish_reason?: string | null;
  }[];
  error?: { message?: string };
}

export function createOpenRouterProvider(apiKey: string, model: string): AiProvider {
  return {
    id: 'openrouter',
    label: 'OpenRouter',
    model,

    async *stream(request: AiRequest): AsyncGenerator<AiStreamEvent> {
      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
            // OpenRouter attributes traffic with these; they are not secrets.
            'HTTP-Referer': siteConfig.url,
            'X-Title': siteConfig.name,
          },
          body: JSON.stringify({
            model,
            messages: toOpenAiMessages(request.system, request.messages),
            tools: toOpenAiTools(request.tools),
            tool_choice: request.tools.length ? 'auto' : undefined,
            max_tokens: request.maxOutputTokens,
            temperature: request.effort === 'low' ? 0.3 : 0.5,
            stream: true,
          }),
          signal: request.signal,
        });
      } catch (error) {
        throw connectionFailure(error, 'openrouter');
      }

      if (!response.ok) throw await failureFrom(response, 'openrouter');

      // Tool calls arrive as fragments keyed by index; the name lands on the
      // first fragment and the arguments accumulate as a JSON string.
      const partial = new Map<number, { id: string; name: string; args: string }>();
      let finish: string | null | undefined;

      for await (const raw of readSSE(response, 'openrouter')) {
        const chunk = raw as OpenAiChunk;

        // OpenRouter reports upstream failures inside a 200 stream.
        if (chunk.error?.message) {
          throw connectionFailure(new Error(chunk.error.message), 'openrouter');
        }

        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) finish = choice.finish_reason;

        const text = choice?.delta?.content;
        if (typeof text === 'string' && text) yield { type: 'text', value: text };

        for (const fragment of choice?.delta?.tool_calls ?? []) {
          const existing = partial.get(fragment.index) ?? {
            id: fragment.id ?? `openrouter-${fragment.index}`,
            name: '',
            args: '',
          };
          if (fragment.id) existing.id = fragment.id;
          if (fragment.function?.name) existing.name = fragment.function.name;
          if (fragment.function?.arguments) existing.args += fragment.function.arguments;
          partial.set(fragment.index, existing);
        }
      }

      if (partial.size) {
        const calls: AiToolCall[] = [];
        for (const [, call] of [...partial.entries()].sort((a, b) => a[0] - b[0])) {
          if (!call.name) continue;
          let args: Record<string, unknown> = {};
          try {
            args = call.args ? (JSON.parse(call.args) as Record<string, unknown>) : {};
          } catch {
            // A truncated argument string means the call is unusable; skipping
            // it is better than handing a tool a half-parsed object.
            continue;
          }
          calls.push({ id: call.id, name: call.name, arguments: args });
        }

        if (calls.length) {
          yield { type: 'tool_calls', calls };
          yield { type: 'end', reason: 'tool_calls' };
          return;
        }
      }

      yield {
        type: 'end',
        reason: finish === 'length' ? 'length' : finish === 'stop' ? 'stop' : 'other',
      };
    },
  };
}
