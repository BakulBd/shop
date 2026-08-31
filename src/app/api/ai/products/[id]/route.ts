import type { NextRequest } from 'next/server';

import { createPublicClient } from '@/lib/supabase/public';
import { aiError, aiJson, aiOptions, handleAiError, throttle } from '@/lib/ai/api-response';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function OPTIONS() {
  return aiOptions();
}

/**
 * GET /api/ai/products/{id-or-slug}
 *
 * The complete machine-readable product: price, currency, availability, stock,
 * variants, SKU, brand, category, specifications, images, seller, shipping,
 * return policy and ratings — everything an agent needs to decide, in one call.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const limited = throttle(request, 'product', 240);
  if (limited) return limited;

  const { id } = await ctx.params;
  if (!id || id.length > 120) return aiError('Invalid product identifier.', 400);

  try {
    const supabase = createPublicClient();
    const isUuid = UUID.test(id);
    const { data, error } = await supabase.rpc('ai_product', {
      p_id: isUuid ? id : null,
      p_slug: isUuid ? null : id,
    });
    if (error) throw error;

    if (!data) {
      return aiError('Product not found.', 404, 'It may be withdrawn, or the shop may be inactive.');
    }

    return aiJson({ product: data });
  } catch (error) {
    return handleAiError('api.ai.product', error);
  }
}
