import type { NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { aiError, aiJson, aiOptions, handleAiError, num, throttle } from '@/lib/ai/api-response';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function OPTIONS() {
  return aiOptions();
}

/**
 * GET /api/ai/recommendations?product=uuid&kind=also_bought|bundle|trending
 *
 * Aggregate, non-personal recommendations only. There is deliberately no
 * per-user variant of this endpoint — an agent asking "what would this
 * customer like" would be asking us to hand over someone's behaviour.
 */
export async function GET(request: NextRequest) {
  const limited = throttle(request, 'recommendations', 120);
  if (limited) return limited;

  const p = request.nextUrl.searchParams;
  const productId = p.get('product');
  const kind = p.get('kind') ?? 'also_bought';
  const limit = num(p.get('limit')) ?? 8;

  try {
    const supabase = createPublicClient();

    if (kind === 'trending') {
      const { data, error } = await supabase.rpc('product_rail', {
        p_kind: 'trending',
        p_limit: limit,
      });
      if (error) throw error;
      return aiJson({ kind, products: data ?? [] });
    }

    if (!productId || !UUID.test(productId)) {
      return aiError('A valid product id is required.', 400, 'product=<uuid>');
    }

    if (kind === 'bundle') {
      const { data, error } = await supabase.rpc('frequently_bought_together', {
        p_product_id: productId,
        p_limit: Math.min(limit, 5),
      });
      if (error) throw error;
      const result = data as { source: string; items: unknown[] };
      return aiJson({
        kind,
        // Say plainly where the suggestion came from rather than implying
        // co-purchase evidence that may not exist.
        basis: result?.source ?? 'copurchase',
        products: result?.items ?? [],
      });
    }

    const { data, error } = await supabase.rpc('also_bought', {
      p_product_id: productId,
      p_limit: limit,
    });
    if (error) throw error;
    return aiJson({ kind: 'also_bought', products: data ?? [] });
  } catch (error) {
    return handleAiError('api.ai.recommendations', error);
  }
}
