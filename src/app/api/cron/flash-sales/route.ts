import { NextResponse, type NextRequest } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

/**
 * Starts and ends flash sales on time.
 *
 * `effective_price()` already compares against `starts_at` and `ends_at`, so a
 * campaign cannot actually sell at the wrong price even if this never runs —
 * the status column is for listing and merchandising. Running it every minute
 * keeps the two in step so a finished campaign disappears from the storefront
 * rather than lingering with a zeroed countdown.
 */
function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return (
    request.headers.get('authorization') === `Bearer ${secret}` ||
    request.nextUrl.searchParams.get('key') === secret
  );
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data, error } = await createAdminClient().rpc('refresh_flash_sales');
    if (error) throw error;
    return NextResponse.json({ ok: true, ...(data as object) });
  } catch (error) {
    logError('cron.flashSales', error);
    return NextResponse.json({ error: 'Job failed' }, { status: 500 });
  }
}
