import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { aiErrorMessage, isAiConfigured } from '@/lib/ai/client';
import { runAssistant, toSSE } from '@/lib/ai/run';
import type { ToolTraceEntry } from '@/lib/ai/tools';
import type { AiMessage, AiTool } from '@/lib/ai/types';
import { logError } from '@/lib/errors';
import { rateLimit, rateLimitMessage } from '@/lib/rate-limit';

const MAX_HISTORY = 12;
const MAX_MESSAGE_LENGTH = 2000;

/**
 * Shared handler for the vendor assistant and the admin copilot.
 *
 * Both answer questions about data the caller can already query in their own
 * dashboard — the assistant is a faster way to ask, not a wider door. Access is
 * settled before this runs, and again inside every tool by the database.
 */
export async function handleBusinessAssistant(
  request: NextRequest,
  options: {
    userId: string;
    system: string;
    tools: AiTool[];
    runTool: (name: string, input: Record<string, unknown>, trace: ToolTraceEntry[]) => Promise<string>;
    scope: string;
  },
): Promise<NextResponse> {
  if (!isAiConfigured()) {
    return NextResponse.json(
      { error: 'The assistant is not configured on this deployment.' },
      { status: 503 },
    );
  }

  let body: { messages?: { role: 'user' | 'assistant'; content: string }[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const limit = rateLimit(`${options.scope}:${options.userId}`, 40, 5 * 60_000);
  if (!limit.success) {
    return NextResponse.json({ error: rateLimitMessage(limit) }, { status: 429 });
  }

  const messages: AiMessage[] = (body.messages ?? [])
    .slice(-MAX_HISTORY)
    .filter((m) => typeof m.content === 'string' && m.content.trim())
    .map((m) => ({
      role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: m.content.slice(0, MAX_MESSAGE_LENGTH),
    }));

  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length) {
    return NextResponse.json({ error: 'Ask a question first.' }, { status: 400 });
  }

  const trace: ToolTraceEntry[] = [];

  try {
    const events = runAssistant({
      system: options.system,
      messages,
      tools: options.tools,
      trace,
      // Analytics questions are worth more reasoning than a product lookup:
      // "why did sales drop" means correlating several series honestly.
      effort: 'medium',
      // Vendor and admin questions are analytical, so they get the stronger
      // model and more room to work through a funnel honestly.
      reasoning: true,
      maxTurns: 8,
      runTool: (name, input) => options.runTool(name, input, trace),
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
    logError(options.scope, error);
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: 500 });
  }
}
