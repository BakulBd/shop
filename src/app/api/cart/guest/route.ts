import { NextResponse, type NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

/**
 * Prices a guest cart.
 *
 * The browser sends only product/variant references; every price, discount and
 * availability warning in the response is computed by `guest_cart_preview()`
 * from the catalogue. Uses the cookie-free anon client, so it reads exactly
 * what a signed-out visitor is allowed to read.
 */
export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const items = Array.isArray((body as { items?: unknown })?.items)
      ? (body as { items: unknown[] }).items.slice(0, 100)
      : [];

    if (!items.length) {
      return NextResponse.json({ lines: [], subtotal: 0, item_count: 0, delivery_fee: 0 });
    }

    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc('guest_cart_preview', { p_items: items });
    if (error) throw error;

    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    logError('api.cart.guest', error);
    return NextResponse.json(
      { lines: [], subtotal: 0, item_count: 0, delivery_fee: 0, error: 'Could not load your cart.' },
      { status: 200 },
    );
  }
}
