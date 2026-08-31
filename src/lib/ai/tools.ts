import 'server-only';

import type { AiTool } from '@/lib/ai/types';

import { createClient } from '@/lib/supabase/server';
import { createPublicClient } from '@/lib/supabase/public';
import { logError } from '@/lib/errors';

/**
 * The assistant's tools.
 *
 * Everything the model says about a product has to come through one of these —
 * it has no product knowledge of its own and is instructed never to invent any.
 * Each tool is a thin wrapper over the same database functions the storefront
 * uses, so the assistant cannot see more than the person it is talking to.
 *
 * Three properties matter here:
 *
 *   1. **Grounded.** Prices, stock and ratings are read live, per call. The
 *      model never quotes a number it was not just handed.
 *   2. **Scoped.** Shopper tools use the request's own Supabase session, so RLS
 *      applies exactly as it would in the browser. A tool cannot reach another
 *      customer's cart or a vendor's cost price because the database refuses.
 *   3. **Non-spending.** `add_to_cart` is the furthest any tool goes, and only
 *      when the shopper has granted it. No tool places an order.
 */

export interface ToolContext {
  /** Only set for a signed-in shopper; guests get the public client. */
  userId: string | null;
  permissions: {
    can_search: boolean;
    can_compare: boolean;
    can_add_to_cart: boolean;
    can_track_prices: boolean;
  };
  /** Records what the assistant actually did, for the transparency panel. */
  trace: ToolTraceEntry[];
}

export interface ToolTraceEntry {
  tool: string;
  summary: string;
  count?: number;
}

export const SHOPPER_TOOLS: AiTool[] = [
  {
    name: 'search_products',
    description:
      'Search the live product catalogue. Use this for every product question — you have no product knowledge of your own. Returns real prices, stock and ratings. Supports typos.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What the shopper is looking for, in plain words.' },
        min_price: { type: 'number', description: 'Lowest acceptable price.' },
        max_price: { type: 'number', description: 'Highest acceptable price — their budget.' },
        min_rating: { type: 'number', description: 'Minimum average rating, 1 to 5.' },
        in_stock: { type: 'boolean', description: 'Only products that can be bought right now.' },
        category: { type: 'string', description: 'Category slug, if one is known.' },
        shop: { type: 'string', description: 'Shop slug, to search within one seller.' },
        sort: {
          type: 'string',
          enum: ['relevance', 'price_asc', 'price_desc', 'rating', 'popular', 'newest', 'discount'],
        },
        limit: { type: 'number', description: 'How many to return, 1 to 20.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_product',
    description:
      'Full detail for one product: specifications, variants, stock, shipping, return policy and seller. Use before recommending, so what you say about it is accurate.',
    parameters: {
      type: 'object',
      properties: {
        id_or_slug: { type: 'string', description: 'The product id or its URL slug.' },
      },
      required: ['id_or_slug'],
      additionalProperties: false,
    },
  },
  {
    name: 'compare_products',
    description:
      'Compare two to six products side by side, with the union of their specification keys so differences line up.',
    parameters: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          description: 'Two to six product ids.',
        },
      },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_recommendations',
    description:
      'Related products for one product: what customers bought alongside it, or a suggested bundle. The response says which basis was used.',
    parameters: {
      type: 'object',
      properties: {
        product_id: { type: 'string' },
        kind: { type: 'string', enum: ['also_bought', 'bundle'] },
      },
      required: ['product_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_my_cart',
    description:
      "Read the shopper's current cart, with live prices and any availability problems. Use it before suggesting they check out, or when they ask what is in their basket.",
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'add_to_cart',
    description:
      "Add a product to the shopper's cart. Only call this when they have clearly asked for it. Never add anything speculatively, and never add more than they asked for.",
    parameters: {
      type: 'object',
      properties: {
        product_id: { type: 'string' },
        variant_id: { type: 'string', description: 'Required when the product has options.' },
        quantity: { type: 'number', description: 'Defaults to 1.' },
      },
      required: ['product_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'track_price',
    description:
      'Watch a product and notify the shopper when it falls to their target price. The target must be below the current price.',
    parameters: {
      type: 'object',
      properties: {
        product_id: { type: 'string' },
        target_price: { type: 'number' },
      },
      required: ['product_id', 'target_price'],
      additionalProperties: false,
    },
  },
];

/** Trimmed so a long catalogue cannot crowd out the conversation. */
function compact(value: unknown, max = 6000): string {
  const json = JSON.stringify(value);
  return json.length <= max ? json : `${json.slice(0, max)}… (truncated)`;
}

export async function runShopperTool(
  name: string,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<string> {
  try {
    // A signed-in shopper's tools run under their own session, so RLS decides
    // what they can see. Guests get the anonymous client.
    const supabase = ctx.userId ? await createClient() : createPublicClient();

    switch (name) {
      case 'search_products': {
        if (!ctx.permissions.can_search) return denied('search');
        const { data, error } = await supabase.rpc('ai_search', {
          p_query: String(input.query ?? ''),
          p_min_price: numberOrNull(input.min_price),
          p_max_price: numberOrNull(input.max_price),
          p_min_rating: numberOrNull(input.min_rating),
          p_in_stock: typeof input.in_stock === 'boolean' ? input.in_stock : null,
          p_category: stringOrNull(input.category),
          p_shop: stringOrNull(input.shop),
          p_sort: stringOrNull(input.sort) ?? 'relevance',
          p_limit: Math.min(Number(input.limit) || 8, 20),
        });
        if (error) throw error;

        const result = data as { total_matches: number; returned: number; results: unknown[] };
        ctx.trace.push({
          tool: 'search_products',
          summary: `Searched the catalogue for “${String(input.query ?? '')}”`,
          count: Number(result?.total_matches ?? 0),
        });
        return compact(result);
      }

      case 'get_product': {
        const key = String(input.id_or_slug ?? '');
        const isUuid = /^[0-9a-f-]{36}$/i.test(key);
        const { data, error } = await supabase.rpc('ai_product', {
          p_id: isUuid ? key : null,
          p_slug: isUuid ? null : key,
        });
        if (error) throw error;
        if (!data) return JSON.stringify({ found: false, note: 'No such product is on sale.' });

        ctx.trace.push({
          tool: 'get_product',
          summary: `Read the full listing for ${(data as { name?: string }).name ?? 'a product'}`,
        });
        return compact(data);
      }

      case 'compare_products': {
        if (!ctx.permissions.can_compare) return denied('compare');
        const ids = Array.isArray(input.ids)
          ? input.ids.map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 6)
          : [];
        if (ids.length < 2) {
          return JSON.stringify({ error: 'Give at least two valid product ids.' });
        }
        const { data, error } = await supabase.rpc('ai_compare', { p_ids: ids });
        if (error) throw error;

        ctx.trace.push({
          tool: 'compare_products',
          summary: 'Compared products side by side',
          count: ids.length,
        });
        return compact(data, 9000);
      }

      case 'get_recommendations': {
        const productId = String(input.product_id ?? '');
        const kind = input.kind === 'bundle' ? 'bundle' : 'also_bought';
        const { data, error } =
          kind === 'bundle'
            ? await supabase.rpc('frequently_bought_together', {
                p_product_id: productId,
                p_limit: 4,
              })
            : await supabase.rpc('also_bought', { p_product_id: productId, p_limit: 6 });
        if (error) throw error;

        ctx.trace.push({ tool: 'get_recommendations', summary: 'Looked up related products' });
        return compact({ kind, data });
      }

      case 'get_my_cart': {
        if (!ctx.userId) {
          return JSON.stringify({
            signed_in: false,
            note: 'The shopper is not signed in, so there is no server-side cart to read. Their basket is held in their browser until they sign in.',
          });
        }
        const { data, error } = await supabase
          .from('cart_items')
          .select(
            'id, quantity, product:products!inner(id, name, slug, price, stock_quantity, shop:shops!inner(name))',
          )
          .eq('saved_for_later', false);
        if (error) throw error;

        ctx.trace.push({
          tool: 'get_my_cart',
          summary: 'Checked the cart',
          count: (data ?? []).length,
        });
        return compact({ signed_in: true, items: data ?? [] });
      }

      case 'add_to_cart': {
        if (!ctx.userId) {
          return JSON.stringify({
            ok: false,
            reason: 'not_signed_in',
            note: 'Tell the shopper to sign in, or to add it from the product page — their guest basket lives in their browser.',
          });
        }
        if (!ctx.permissions.can_add_to_cart) {
          return JSON.stringify({
            ok: false,
            reason: 'permission_off',
            note: 'The shopper has not allowed the assistant to change their cart. Give them the product link and let them add it themselves.',
          });
        }

        const { data, error } = await supabase.rpc('add_to_cart', {
          p_product_id: String(input.product_id ?? ''),
          p_variant_id: stringOrNull(input.variant_id),
          p_quantity: Math.min(Math.max(Number(input.quantity) || 1, 1), 10),
        });
        if (error) {
          // A refusal here is information for the model, not a crash.
          return JSON.stringify({ ok: false, reason: error.message });
        }

        ctx.trace.push({ tool: 'add_to_cart', summary: 'Added an item to the cart' });
        return compact({ ok: true, ...(data as object) });
      }

      case 'track_price': {
        if (!ctx.userId) {
          return JSON.stringify({ ok: false, reason: 'not_signed_in' });
        }
        if (!ctx.permissions.can_track_prices) return denied('track prices');

        const { data, error } = await supabase.rpc('set_price_alert', {
          p_product_id: String(input.product_id ?? ''),
          p_target_price: Number(input.target_price),
          p_variant_id: null,
        });
        if (error) return JSON.stringify({ ok: false, reason: error.message });

        ctx.trace.push({ tool: 'track_price', summary: 'Set a price alert' });
        return compact({ ok: true, ...(data as object) });
      }

      default:
        return JSON.stringify({ error: `Unknown tool: ${name}` });
    }
  } catch (error) {
    logError(`ai.tool.${name}`, error);
    // Hand the model a usable failure rather than killing the turn.
    return JSON.stringify({
      error: 'That lookup failed. Tell the shopper you could not check just now.',
    });
  }
}

function denied(action: string) {
  return JSON.stringify({
    error: `The shopper has not allowed the assistant to ${action}.`,
  });
}

function numberOrNull(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
