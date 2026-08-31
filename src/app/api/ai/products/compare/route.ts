import type { NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { aiError, aiJson, aiOptions, handleAiError, throttle } from '@/lib/ai/api-response';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function OPTIONS() {
  return aiOptions();
}

/**
 * GET /api/ai/products/compare?ids=uuid,uuid,uuid
 *
 * Side-by-side comparison of up to six products, plus the union of every
 * specification key across them so an agent can line up the differences without
 * guessing which attributes exist.
 */
export async function GET(request: NextRequest) {
  const limited = throttle(request, 'compare', 60);
  if (limited) return limited;

  const ids = (request.nextUrl.searchParams.get('ids') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => UUID.test(id))
    .slice(0, 6);

  if (ids.length < 2) {
    return aiError('Provide at least two product ids.', 400, 'ids=uuid,uuid — up to six.');
  }

  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc('ai_compare', { p_ids: ids });
    if (error) throw error;
    return aiJson(data as object);
  } catch (error) {
    return handleAiError('api.ai.compare', error);
  }
}
