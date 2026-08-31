import { afterEach, describe, expect, it } from 'vitest';

import { toGeminiContents, toGeminiSchema, toGeminiTools } from '@/lib/ai/providers/gemini';
import { toOpenAiMessages, toOpenAiTools } from '@/lib/ai/providers/openrouter';
import { failureFrom, readSSE } from '@/lib/ai/providers/sse';
import { describeProviders, getProviderChain, isAiConfigured } from '@/lib/ai/client';
import { AiNotConfiguredError, type AiMessage, type AiTool } from '@/lib/ai/types';

/**
 * The two provider adapters translate one conversation into two different wire
 * formats. Getting a tool result attached to the wrong turn does not throw — it
 * produces an assistant that quietly ignores what a tool told it, which is
 * exactly the failure the grounding rules exist to prevent. So the translation
 * is tested directly, without a network.
 */

const TOOL: AiTool = {
  name: 'search_products',
  description: 'Search the catalogue.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What to look for.' },
      filters: {
        type: 'object',
        properties: { in_stock: { type: 'boolean' } },
        additionalProperties: false,
      },
    },
    required: ['query'],
    additionalProperties: false,
  },
};

const CONVERSATION: AiMessage[] = [
  { role: 'user', content: 'headphones under 15000' },
  {
    role: 'assistant',
    content: 'Let me look.',
    toolCalls: [{ id: 'call-1', name: 'search_products', arguments: { query: 'headphones' } }],
  },
  { role: 'tool', results: [{ id: 'call-1', name: 'search_products', content: '{"results":[]}' }] },
];

describe('gemini adapter', () => {
  it('strips schema keywords Gemini rejects, at every depth', () => {
    const schema = toGeminiSchema(TOOL.parameters) as Record<string, unknown>;
    expect(schema.additionalProperties).toBeUndefined();
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual(['query']);

    const properties = schema.properties as Record<string, Record<string, unknown>>;
    expect(properties.query.type).toBe('string');
    // Nested objects are narrowed too, not just the top level.
    expect(properties.filters.additionalProperties).toBeUndefined();
    expect((properties.filters.properties as Record<string, unknown>).in_stock).toEqual({
      type: 'boolean',
    });
  });

  it('declares tools under functionDeclarations', () => {
    const tools = toGeminiTools([TOOL]) as { functionDeclarations: { name: string }[] }[];
    expect(tools).toHaveLength(1);
    expect(tools[0].functionDeclarations[0].name).toBe('search_products');
  });

  it('sends no tools block when there are none', () => {
    expect(toGeminiTools([])).toBeUndefined();
  });

  it('renames the assistant role to model and returns tool results as a user turn', () => {
    const contents = toGeminiContents(CONVERSATION) as {
      role: string;
      parts: Record<string, unknown>[];
    }[];

    expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);

    // The model turn carries the text and the call together.
    expect(contents[1].parts[0]).toEqual({ text: 'Let me look.' });
    expect(contents[1].parts[1]).toEqual({
      functionCall: { name: 'search_products', args: { query: 'headphones' } },
    });

    // The result is paired by name, which is how Gemini matches them.
    expect(contents[2].parts[0]).toEqual({
      functionResponse: { name: 'search_products', response: { result: '{"results":[]}' } },
    });
  });

  it('omits an empty text part rather than sending a blank one', () => {
    const contents = toGeminiContents([
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'c', name: 'get_my_cart', arguments: {} }],
      },
    ]) as { parts: Record<string, unknown>[] }[];

    expect(contents[0].parts).toHaveLength(1);
    expect(contents[0].parts[0]).toHaveProperty('functionCall');
  });
});

describe('openrouter adapter', () => {
  it('puts the system prompt in the first message', () => {
    const messages = toOpenAiMessages('SYSTEM', CONVERSATION) as Record<string, unknown>[];
    expect(messages[0]).toEqual({ role: 'system', content: 'SYSTEM' });
  });

  it('pairs each tool result with its call id', () => {
    const messages = toOpenAiMessages('SYSTEM', CONVERSATION) as Record<string, unknown>[];

    expect(messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool']);

    const assistant = messages[2] as { tool_calls: { id: string; function: { arguments: string } }[] };
    expect(assistant.tool_calls[0].id).toBe('call-1');
    // Arguments travel as a JSON string in this shape, not as an object.
    expect(JSON.parse(assistant.tool_calls[0].function.arguments)).toEqual({
      query: 'headphones',
    });

    expect(messages[3]).toEqual({
      role: 'tool',
      tool_call_id: 'call-1',
      content: '{"results":[]}',
    });
  });

  it('expands several results from one turn into one message each', () => {
    const messages = toOpenAiMessages('S', [
      {
        role: 'tool',
        results: [
          { id: 'a', name: 'x', content: '1' },
          { id: 'b', name: 'y', content: '2' },
        ],
      },
    ]) as Record<string, unknown>[];

    expect(messages).toHaveLength(3);
    expect(messages[1].tool_call_id).toBe('a');
    expect(messages[2].tool_call_id).toBe('b');
  });

  it('keeps the full JSON Schema, which this shape accepts', () => {
    const tools = toOpenAiTools([TOOL]) ?? [];
    expect(tools[0].type).toBe('function');
    expect(tools[0].function.parameters.additionalProperties).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('SSE framing', () => {
  it('parses events split across network chunks', async () => {
    // A real stream does not arrive on event boundaries.
    const response = sseResponse(['data: {"a"', ':1}\n\ndata: {"a":2}\n\n']);
    const seen: unknown[] = [];
    for await (const event of readSSE(response, 'test')) seen.push(event);
    expect(seen).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('ignores keep-alives, comments and the terminator', async () => {
    const response = sseResponse([': ping\n\ndata: [DONE]\n\ndata: {"a":1}\n\n']);
    const seen: unknown[] = [];
    for await (const event of readSSE(response, 'test')) seen.push(event);
    expect(seen).toEqual([{ a: 1 }]);
  });

  it('skips an unparseable frame rather than failing the answer', async () => {
    const response = sseResponse(['data: not json\n\ndata: {"a":1}\n\n']);
    const seen: unknown[] = [];
    for await (const event of readSSE(response, 'test')) seen.push(event);
    expect(seen).toEqual([{ a: 1 }]);
  });

  it('joins multi-line data frames', async () => {
    const response = sseResponse(['data: {"a":\ndata: 1}\n\n']);
    const seen: unknown[] = [];
    for await (const event of readSSE(response, 'test')) seen.push(event);
    expect(seen).toEqual([{ a: 1 }]);
  });
});

describe('failure classification', () => {
  it('fails over on transient errors and on a bad key', async () => {
    for (const status of [401, 403, 429, 500, 502, 503]) {
      const error = await failureFrom(new Response('nope', { status }), 'gemini');
      expect(error.retryable, `status ${status}`).toBe(true);
      expect(error.status).toBe(status);
    }
  });

  it('does not fail over on a request we malformed ourselves', async () => {
    // Sending the same broken request to a second provider just fails twice.
    for (const status of [400, 404, 422]) {
      const error = await failureFrom(new Response('bad', { status }), 'gemini');
      expect(error.retryable, `status ${status}`).toBe(false);
    }
  });
});

describe('provider chain', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env.GEMINI_API_KEY = original.GEMINI_API_KEY;
    process.env.GOOGLE_AI_API_KEY = original.GOOGLE_AI_API_KEY;
    process.env.OPENROUTER_API_KEY = original.OPENROUTER_API_KEY;
  });

  function setKeys(gemini?: string, openrouter?: string) {
    delete process.env.GOOGLE_AI_API_KEY;
    if (gemini) process.env.GEMINI_API_KEY = gemini;
    else delete process.env.GEMINI_API_KEY;
    if (openrouter) process.env.OPENROUTER_API_KEY = openrouter;
    else delete process.env.OPENROUTER_API_KEY;
  }

  it('puts Gemini first and OpenRouter second', () => {
    setKeys('g', 'o');
    expect(getProviderChain().map((p) => p.id)).toEqual(['gemini', 'openrouter']);
  });

  it('runs on either key alone', () => {
    setKeys('g', undefined);
    expect(getProviderChain().map((p) => p.id)).toEqual(['gemini']);
    setKeys(undefined, 'o');
    expect(getProviderChain().map((p) => p.id)).toEqual(['openrouter']);
  });

  it('reports itself unconfigured with no key, rather than half-working', () => {
    setKeys(undefined, undefined);
    expect(isAiConfigured()).toBe(false);
    expect(() => getProviderChain()).toThrow(AiNotConfiguredError);
    expect(describeProviders()).toEqual({ primary: null, backup: null });
  });

  it('uses the stronger model for analytical questions', () => {
    setKeys('g', undefined);
    const chat = getProviderChain().at(0);
    const analysis = getProviderChain({ reasoning: true }).at(0);
    expect(analysis?.model).not.toBe(chat?.model);
  });
});
