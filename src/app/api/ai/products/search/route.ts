import type { NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { aiError, aiJson, aiOptions, bool, handleAiError, num, throttle } from '@/lib/ai/api-response';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return aiOptions();
}

/**
 * GET /api/ai/products/search
 *
 * Structured product search for AI agents. Same ranking as the human
 * storefront — the only difference is the response shape.
 *
 * ?q= &min_price= &max_price= &min_rating= &in_stock= &category= &shop=
 * &sort=relevance|price_asc|price_desc|rating|popular|newest|discount &limit=
 */
export async function GET(request: NextRequest) {
  const limited = throttle(request, 'search', 120);
  if (limited) return limited;

  const p = request.nextUrl.searchParams;
  const query = p.get('q')?.trim() ?? null;

  if (query && query.length > 200) {
    return aiError('Query is too long.', 400, 'Keep the query under 200 characters.');
  }

  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc('ai_search', {
      p_query: query,
      p_min_price: num(p.get('min_price')) ?? null,
      p_max_price: num(p.get('max_price')) ?? null,
      p_min_rating: num(p.get('min_rating')) ?? null,
      p_in_stock: bool(p.get('in_stock')) ?? null,
      p_category: p.get('category') ?? null,
      p_shop: p.get('shop') ?? null,
      p_sort: p.get('sort') ?? 'relevance',
      p_limit: num(p.get('limit')) ?? 10,
    });
    if (error) throw error;

    return aiJson(data as object);
  } catch (error) {
    return handleAiError('api.ai.search', error);
  }
}
