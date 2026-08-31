import { NextResponse, type NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { logError } from '@/lib/errors';

/**
 * Hydrates a list of product ids into cards.
 *
 * Used by "recently viewed", which is stored in the visitor's browser rather
 * than on the server. Only active products in active shops come back, so an id
 * for something withdrawn simply disappears from the rail.
 */
export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const raw = (body as { ids?: unknown })?.ids;
    const ids = Array.isArray(raw)
      ? raw.filter((id): id is string => typeof id === 'string').slice(0, 24)
      : [];

    if (!ids.length) return NextResponse.json({ products: [] });

    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc('product_cards', { p_ids: ids });
    if (error) throw error;

    return NextResponse.json(
      { products: data ?? [] },
      { headers: { 'Cache-Control': 'private, max-age=60' } },
    );
  } catch (error) {
    logError('api.products.cards', error);
    return NextResponse.json({ products: [] }, { status: 200 });
  }
}
