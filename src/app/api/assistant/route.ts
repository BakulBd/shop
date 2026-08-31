import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { aiErrorMessage, isAiConfigured } from '@/lib/ai/client';
import { SHOPPER_SYSTEM_PROMPT } from '@/lib/ai/prompts';
import { SHOPPER_TOOLS, runShopperTool, type ToolTraceEntry } from '@/lib/ai/tools';
import { runAssistant, toSSE } from '@/lib/ai/run';
import type { AiMessage } from '@/lib/ai/types';
import { logError } from '@/lib/errors';
import { rateLimit, rateLimitMessage } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Only the last few turns are replayed; a shopping session is not a diary. */
const MAX_HISTORY = 12;
const MAX_MESSAGE_LENGTH = 2000;

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * The shopping assistant.
 *
 * Streams Server-Sent Events: `step` for progress, `text` for the answer,
 * `trace` for the transparency panel. Every product fact in the answer comes
 * from a tool call against the live catalogue — see `src/lib/ai/tools.ts`.
 */
export async function POST(request: NextRequest) {
  if (!isAiConfigured()) {
    return NextResponse.json(
      { error: 'The assistant is not configured on this deployment.' },
      { status: 503 },
    );
  }

  let body: { messages?: IncomingMessage[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const incoming = Array.isArray(body.messages) ? body.messages : [];
  if (!incoming.length) {
    return NextResponse.json({ error: 'Say something first.' }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Signed-in shoppers are throttled per account; guests per IP.
  const key =
    user?.id ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'anonymous';
  const limit = rateLimit(`assistant:${key}`, user ? 30 : 12, 5 * 60_000);
  if (!limit.success) {
    return NextResponse.json({ error: rateLimitMessage(limit) }, { status: 429 });
  }

  // What the assistant is allowed to do on this shopper's behalf. Anything that
  // touches their cart is off unless they turned it on.
  let permissions = {
    can_search: true,
    can_compare: true,
    can_add_to_cart: false,
    can_track_prices: true,
  };
  if (user) {
    const { data } = await supabase.rpc('agent_permissions_for_me');
    if (data) permissions = { ...permissions, ...(data as typeof permissions) };
  }

  const messages: AiMessage[] = incoming
    .slice(-MAX_HISTORY)
    .filter((m) => typeof m.content === 'string' && m.content.trim())
    .map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content.slice(0, MAX_MESSAGE_LENGTH),
    }));

  // The API requires the first message to be from the user.
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length) {
    return NextResponse.json({ error: 'Say something first.' }, { status: 400 });
  }

  const trace: ToolTraceEntry[] = [];

  try {
    void supabase.rpc('record_event', {
      p_type: 'assistant.message',
      p_metadata: { signed_in: Boolean(user) },
    });

    const events = runAssistant({
      system: SHOPPER_SYSTEM_PROMPT,
      messages,
      tools: SHOPPER_TOOLS,
      trace,
      // A shopping answer is short and the shopper is waiting: low effort keeps
      // it responsive, and the grounding comes from tools rather than thinking.
      effort: 'low',
      runTool: (name, input) =>
        runShopperTool(name, input, { userId: user?.id ?? null, permissions, trace }),
      signal: request.signal,
    });

    return new NextResponse(toSSE(events), {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    logError('api.assistant', error);
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: 500 });
  }
}
