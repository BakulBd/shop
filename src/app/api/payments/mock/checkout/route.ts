import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * The mock gateway's hosted page.
 *
 * Stands in for a real checkout so the whole payment path — redirect, webhook,
 * amount check, settlement, return — can be exercised without gateway
 * credentials. It posts a signed webhook to our own endpoint exactly as a
 * gateway would, then sends the shopper back.
 *
 * It refuses to exist in production. A route that can mark orders paid is not
 * something to leave switched on behind a feature flag.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.MOCK_PAYMENT_SECRET;
  if (process.env.NODE_ENV === 'production' || !secret) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const reference = params.get('ref');
  const orderId = params.get('order');
  const amount = params.get('amount');
  // `?outcome=fail` drives the failure path; `?amount_override=` drives the
  // amount-mismatch path, which is the one worth proving refuses.
  const outcome = params.get('outcome') === 'fail' ? 'failed' : 'paid';
  const claimed = params.get('amount_override') ?? amount;

  if (!reference || !orderId) {
    return NextResponse.json({ error: 'Missing reference.' }, { status: 400 });
  }

  // The request's own origin, not siteConfig.url: in development those differ
  // whenever the dev server is on a non-default port, and a webhook posted to
  // the wrong origin fails silently.
  const base = request.nextUrl.origin;
  const webhook = await fetch(`${base}/api/payments/mock/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mock-signature': secret },
    body: JSON.stringify({
      reference,
      status: outcome,
      amount: claimed ? Number(claimed) : null,
      currency: params.get('currency') ?? undefined,
    }),
  }).catch(() => null);

  const url = new URL(`/checkout/payment/${orderId}`, base);
  if (!webhook?.ok) url.searchParams.set('gateway', 'unreachable');

  return NextResponse.redirect(url, { status: 303 });
}
