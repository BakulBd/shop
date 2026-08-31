import 'server-only';

import { AI_MAX_TOKENS, getProviderChain } from '@/lib/ai/client';
import { AiProviderError, type AiMessage, type AiTool, type AiToolResult } from '@/lib/ai/types';
import type { ToolTraceEntry } from '@/lib/ai/tools';
import { logError } from '@/lib/errors';

/**
 * The agentic loop, with progress reporting and provider failover.
 *
 * Runs request → tool calls → request until the model is done, streaming three
 * kinds of event out as it goes:
 *
 *   step  — "Searching the catalogue…", so the shopper sees work happening
 *           rather than a blank box.
 *   text  — the answer itself, streamed as it is produced.
 *   trace — what was actually looked up, for the transparency panel.
 *
 * The loop is written by hand rather than using a vendor's tool runner because
 * the progress events have to be emitted *between* turns, because every tool
 * result passes through our own trace before going back to the model, and
 * because the whole thing has to be able to move to a different provider
 * mid-conversation without the caller noticing.
 */

export interface RunEvent {
  type: 'step' | 'text' | 'trace' | 'error' | 'done';
  value?: string;
  trace?: ToolTraceEntry[];
}

export interface RunOptions {
  system: string;
  messages: AiMessage[];
  tools: AiTool[];
  /** Executes one tool call and returns the result as a JSON string. */
  runTool: (name: string, input: Record<string, unknown>) => Promise<string>;
  trace: ToolTraceEntry[];
  effort?: 'low' | 'medium' | 'high';
  /** Uses the stronger model where the question deserves it. */
  reasoning?: boolean;
  /** Guards against a runaway loop; every real answer lands well inside this. */
  maxTurns?: number;
  signal?: AbortSignal;
}

/** Human phrasing for the step indicator, keyed by tool. */
const STEP_LABEL: Record<string, string> = {
  search_products: 'Searching the catalogue',
  get_product: 'Reading the product listing',
  compare_products: 'Comparing the options',
  get_recommendations: 'Looking for related products',
  get_my_cart: 'Checking your cart',
  add_to_cart: 'Adding to your cart',
  track_price: 'Setting up a price alert',
  shop_overview: 'Reading your shop figures',
  shop_products: 'Reading your product list',
  shop_funnel: 'Working through the conversion funnel',
  inventory_forecast: 'Projecting stock levels',
  shop_orders: 'Reading recent orders',
  shop_reviews: 'Reading your reviews',
  platform_overview: 'Reading platform figures',
  platform_funnel: 'Working through the platform funnel',
  platform_health: 'Checking system health',
  top_shops: 'Ranking vendor performance',
  top_products: 'Ranking product performance',
};

export async function* runAssistant(options: RunOptions): AsyncGenerator<RunEvent> {
  const {
    system, messages, tools, runTool, trace,
    effort = 'low', reasoning = false, maxTurns = 6, signal,
  } = options;

  const chain = getProviderChain({ reasoning });
  const conversation: AiMessage[] = [...messages];

  for (let turn = 0; turn < maxTurns; turn++) {
    if (signal?.aborted) return;

    let text = '';
    let toolCalls: { id: string; name: string; arguments: Record<string, unknown> }[] = [];
    let finished = false;
    let lastError: unknown = null;

    // Try each provider in turn. Text already streamed to the browser cannot be
    // taken back, so a failover only happens while nothing has been emitted —
    // otherwise the shopper would see the same answer start twice.
    for (let index = 0; index < chain.length; index++) {
      const provider = chain[index];
      let emitted = false;
      const buffered: RunEvent[] = [];

      try {
        for await (const event of provider.stream({
          system,
          messages: conversation,
          tools,
          maxOutputTokens: AI_MAX_TOKENS,
          effort,
          signal,
        })) {
          if (signal?.aborted) return;

          if (event.type === 'text') {
            text += event.value;
            emitted = true;
            buffered.push({ type: 'text', value: event.value });
          } else if (event.type === 'tool_calls') {
            toolCalls = event.calls;
          } else if (event.type === 'end') {
            finished = true;
          }

          // Flush as soon as anything is produced, so the answer streams.
          while (buffered.length) yield buffered.shift() as RunEvent;
        }

        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        const retryable = error instanceof AiProviderError ? error.retryable : true;
        const nextExists = index < chain.length - 1;

        logError(`ai.provider.${provider.id}`, error, {
          model: provider.model,
          willFailOver: retryable && nextExists && !emitted,
        });

        if (emitted || !retryable || !nextExists) throw error;
        // Otherwise fall through and try the backup with the same conversation.
        text = '';
        toolCalls = [];
        finished = false;
      }
    }

    if (lastError) throw lastError;

    if (!toolCalls.length) {
      // Nothing was said and no tool was called — better to admit it than to
      // leave the shopper looking at an empty bubble.
      if (!text.trim()) {
        yield {
          type: 'text',
          value: finished
            ? 'I could not work that one out. Could you rephrase it?'
            : 'The answer was cut short. Try asking again, more specifically.',
        };
      }
      yield { type: 'trace', trace };
      yield { type: 'done' };
      return;
    }

    conversation.push({ role: 'assistant', content: text, toolCalls });

    for (const call of toolCalls) {
      yield { type: 'step', value: STEP_LABEL[call.name] ?? 'Looking that up' };
    }

    // Parallel tool calls come back together; run them together and return
    // every result in a single turn, as both provider APIs expect.
    const results: AiToolResult[] = await Promise.all(
      toolCalls.map(async (call): Promise<AiToolResult> => {
        try {
          // Arguments are already parsed JSON — never string-match them.
          const content = await runTool(call.name, call.arguments ?? {});
          return { id: call.id, name: call.name, content };
        } catch (error) {
          return {
            id: call.id,
            name: call.name,
            content: JSON.stringify({
              error: error instanceof Error ? error.message : 'Tool failed.',
            }),
          };
        }
      }),
    );

    conversation.push({ role: 'tool', results });
    yield { type: 'trace', trace: [...trace] };
  }

  // Ran out of turns: say so rather than presenting a partial answer as final.
  yield {
    type: 'text',
    value:
      '\n\nI stopped there to avoid going round in circles. Ask me again with a bit more detail and I will pick it up.',
  };
  yield { type: 'trace', trace };
  yield { type: 'done' };
}

/** Encodes a run as Server-Sent Events for the browser. */
export function toSSE(events: AsyncGenerator<RunEvent>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      const send = (event: RunEvent) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));

      try {
        for await (const event of events) send(event);
      } catch (error) {
        logError('ai.stream', error);
        send({
          type: 'error',
          value: error instanceof Error ? error.message : 'The assistant stopped unexpectedly.',
        });
      } finally {
        send({ type: 'done' });
        controller.close();
      }
    },
  });
}
