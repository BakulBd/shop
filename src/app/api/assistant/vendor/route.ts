import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { VENDOR_SYSTEM_PROMPT } from '@/lib/ai/prompts';
import { VENDOR_TOOLS, runVendorTool } from '@/lib/ai/business-tools';
import { handleBusinessAssistant } from '@/lib/ai/business-route';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** The vendor's own shop assistant. Scoped to their shop by the database. */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

  // my_shop_id() resolves from the session — a vendor cannot ask about another.
  const { data: shopId } = await supabase.rpc('my_shop_id');
  if (!shopId) {
    return NextResponse.json({ error: 'You do not have a shop yet.' }, { status: 403 });
  }

  return handleBusinessAssistant(request, {
    userId: user.id,
    system: VENDOR_SYSTEM_PROMPT,
    tools: VENDOR_TOOLS,
    runTool: (name, input, trace) => runVendorTool(name, input, shopId as string, trace),
    scope: 'assistant.vendor',
  });
}
