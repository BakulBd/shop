import { NextResponse, type NextRequest } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getSettings } from '@/lib/config/settings';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Releases stock held by online payments that never completed.
 *
 * Stock is decremented when the order is created, which is the right choice —
 * it is what stops two people buying the last item while one of them is on the
 * gateway's page. The cost is that an abandoned payment holds inventory
 * hostage, so something has to let go of it.
 *
 * The window is a platform setting rather than a constant, because the right
 * answer depends on the gateway: a card authorisation resolves in seconds, a
 * bank transfer can take an hour.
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

  try {
    const settings = await getSettings();
    const supabase = createAdminClient();

    const { data, error } = await supabase.rpc('expire_unpaid_orders', {
      p_minutes: settings.payments.payment_window_minutes ?? 60,
    });
    if (error) throw error;

    return NextResponse.json({ ok: true, ...(data as object) });
  } catch (error) {
    logError('cron.expirePayments', error);
    return NextResponse.json({ error: 'Job failed' }, { status: 500 });
  }
}
