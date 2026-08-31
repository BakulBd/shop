import type { NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { aiJson, aiOptions, handleAiError, num, throttle } from '@/lib/ai/api-response';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return aiOptions();
}

/**
 * GET /api/ai/feed?limit=200&offset=0
 *
 * Paged export of the whole active catalogue in the same shape as the single
 * product endpoint. Intended for search engines, marketplaces, comparison
 * engines and AI shopping platforms that want to ingest rather than crawl.
 */
export async function GET(request: NextRequest) {
  const limited = throttle(request, 'feed', 30);
  if (limited) return limited;

  const p = request.nextUrl.searchParams;

  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc('ai_product_feed', {
      p_limit: num(p.get('limit')) ?? 200,
      p_offset: num(p.get('offset')) ?? 0,
    });
    if (error) throw error;

    return aiJson(data as object, {
      cache: 'public, s-maxage=900, stale-while-revalidate=3600',
    });
  } catch (error) {
    return handleAiError('api.ai.feed', error);
  }
}
