import { NextResponse, type NextRequest } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Abandoned-cart recovery.
 *
 * Finds carts that have been idle past the configured window and still hold
 * items, and sends the owner a nudge — at most twice, never more than once a
 * day. `process_abandoned_carts()` does the selection and the bookkeeping in
 * one transaction so a retry cannot double-notify anyone.
 */
function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization');
  const key = request.nextUrl.searchParams.get('key');
  return header === `Bearer ${secret}` || key === secret;
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const idleMinutes = Number(request.nextUrl.searchParams.get('idle') ?? 120);

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc('process_abandoned_carts', {
      p_idle_minutes: Number.isFinite(idleMinutes) ? Math.max(idleMinutes, 15) : 120,
      p_limit: 200,
    });
    if (error) throw error;

    return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
  } catch (error) {
    logError('cron.abandonedCarts', error);
    return NextResponse.json({ ok: false, error: 'Recovery run failed' }, { status: 500 });
  }
}
