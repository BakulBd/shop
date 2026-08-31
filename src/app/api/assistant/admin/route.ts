import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { ADMIN_SYSTEM_PROMPT } from '@/lib/ai/prompts';
import { ADMIN_TOOLS, runAdminTool } from '@/lib/ai/business-tools';
import { handleBusinessAssistant } from '@/lib/ai/business-route';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * The admin copilot.
 *
 * Requires analytics.read, checked here for a clean error and again inside
 * every analytics function in the database — an admin without the grant gets
 * nothing, whichever way they arrive.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

  const { data: allowed } = await supabase.rpc('has_permission', {
    p_permission: 'analytics.read',
  });
  if (!allowed) {
    return NextResponse.json(
      { error: 'You do not have permission to view analytics.' },
      { status: 403 },
    );
  }

  return handleBusinessAssistant(request, {
    userId: user.id,
    system: ADMIN_SYSTEM_PROMPT,
    tools: ADMIN_TOOLS,
    runTool: (name, input, trace) => runAdminTool(name, input, trace),
    scope: 'assistant.admin',
  });
}
