import { NextResponse, type NextRequest } from 'next/server';

import { drainOutbox } from '@/lib/email/send';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Sends whatever is waiting in the outbox.
 *
 * Runs often, because a receipt that arrives twenty minutes after checkout
 * reads as a system that is not working. Claiming is safe to overlap, so a slow
 * run and the next one starting do not collide.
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
    const result = await drainOutbox(40);
    if (!result.provider) {
      // Not an error: a deployment with no mail provider queues messages and
      // sends nothing, which is a supported state.
      return NextResponse.json({ ok: true, provider: null, note: 'No email provider configured.' });
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    logError('cron.sendEmail', error);
    return NextResponse.json({ error: 'Job failed' }, { status: 500 });
  }
}
