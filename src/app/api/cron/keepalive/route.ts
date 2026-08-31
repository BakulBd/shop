import { NextResponse, type NextRequest } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Keep-alive.
 *
 * A Supabase free-tier project pauses after ~7 days with no activity, which
 * would take the whole storefront down. This runs a cheap indexed read on a
 * schedule (see vercel.json) and records the result in `job_runs`, so the
 * admin System Health page can also show real uptime.
 *
 * Protected by CRON_SECRET: Vercel Cron sends it as a Bearer token, and it can
 * also be supplied as ?key= for an external scheduler such as cron-job.org.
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

  const started = Date.now();
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc('heartbeat');
    if (error) throw error;

    return NextResponse.json({
      ok: true,
      ...(data as Record<string, unknown>),
      round_trip_ms: Date.now() - started,
    });
  } catch (error) {
    logError('cron.keepalive', error);
    return NextResponse.json({ ok: false, error: 'Heartbeat failed' }, { status: 500 });
  }
}
