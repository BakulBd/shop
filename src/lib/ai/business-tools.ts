import 'server-only';

import type { AiTool } from '@/lib/ai/types';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import type { ToolTraceEntry } from '@/lib/ai/tools';

/**
 * Analytics tools for the vendor assistant and the admin copilot.
 *
 * Both run under the caller's own Supabase session, so the database decides
 * what each can see: a vendor's tools return their own shop and nothing else,
 * and every admin analytics function re-checks `analytics.read` itself. The
 * assistant has no privileged path — if the person could not run the query in
 * the dashboard, the model cannot run it either.
 *
 * Both toolsets are strictly read-only. Nothing here changes a price, publishes
 * a product, suspends an account or issues a refund.
 */

function compact(value: unknown, max = 8000): string {
  const json = JSON.stringify(value);
  return json.length <= max ? json : `${json.slice(0, max)}… (truncated)`;
}

/* -------------------------------------------------------------------------- */
/* Vendor                                                                      */
/* -------------------------------------------------------------------------- */

export const VENDOR_TOOLS: AiTool[] = [
  {
    name: 'shop_overview',
    description:
      'Headline figures for this shop over a window: revenue, orders, units, average order value, stock warnings, rating.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number', description: 'Window in days. Default 30.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_funnel',
    description:
      'Views, cart adds, units sold and conversion rate per product. Use this for "high views but low sales" style questions.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' } },
      additionalProperties: false,
    },
  },
  {
    name: 'inventory_forecast',
    description:
      'Days of stock remaining per product, from recent sales velocity. These are projections, not facts — say so when you use them.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number', description: 'Days of history to average over.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_products',
    description: 'This shop\'s products with price, stock, status, rating and units sold.',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['active', 'draft', 'archived', 'pending_review'] },
        limit: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_sales_series',
    description: 'Daily revenue and order counts for this shop, for trend questions.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' } },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_reviews',
    description: 'Recent customer reviews for this shop, with ratings and whether a reply exists.',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'number' } },
      additionalProperties: false,
    },
  },
];

export async function runVendorTool(
  name: string,
  input: Record<string, unknown>,
  shopId: string,
  trace: ToolTraceEntry[],
): Promise<string> {
  try {
    const supabase = await createClient();
    const days = Math.min(Math.max(Number(input.days) || 30, 1), 365);
    const from = new Date(Date.now() - days * 86400000).toISOString();
    const to = new Date().toISOString();

    switch (name) {
      case 'shop_overview': {
        const { data, error } = await supabase.rpc('vendor_dashboard_stats', {
          p_from: from,
          p_to: to,
        });
        if (error) throw error;
        trace.push({ tool: name, summary: `Read shop figures for the last ${days} days` });
        return compact({ window_days: days, ...(data as object) });
      }

      case 'shop_funnel': {
        const { data, error } = await supabase.rpc('shop_funnel', { p_days: days });
        if (error) throw error;
        trace.push({ tool: name, summary: `Analysed the conversion funnel over ${days} days` });
        return compact(data);
      }

      case 'inventory_forecast': {
        const { data, error } = await supabase.rpc('inventory_forecast', { p_days: days });
        if (error) throw error;
        trace.push({ tool: name, summary: 'Projected stock levels from recent sales' });
        return compact({
          note: 'days_of_stock is a projection from recent velocity, not a guarantee.',
          products: data,
        });
      }

      case 'shop_products': {
        let query = supabase
          .from('vendor_products')
          .select(
            'id, name, slug, price, compare_at_price, cost_price, stock_quantity, low_stock_threshold, status, rating_average, rating_count, sold_count, view_count',
          )
          .eq('shop_id', shopId)
          .order('sold_count', { ascending: false })
          .limit(Math.min(Number(input.limit) || 40, 100));

        if (typeof input.status === 'string') query = query.eq('status', input.status);

        const { data, error } = await query;
        if (error) throw error;
        trace.push({ tool: name, summary: 'Read the product list', count: (data ?? []).length });
        return compact(data);
      }

      case 'shop_sales_series': {
        const { data, error } = await supabase.rpc('vendor_sales_series', {
          p_from: from,
          p_to: to,
        });
        if (error) throw error;
        trace.push({ tool: name, summary: `Read the daily sales trend over ${days} days` });
        return compact(data);
      }

      case 'shop_reviews': {
        const { data, error } = await supabase
          .from('reviews')
          .select('rating, title, content, vendor_reply, created_at, product:products(name)')
          .eq('shop_id', shopId)
          .order('created_at', { ascending: false })
          .limit(Math.min(Number(input.limit) || 25, 50));
        if (error) throw error;
        trace.push({ tool: name, summary: 'Read recent reviews', count: (data ?? []).length });
        return compact(data);
      }

      default:
        return JSON.stringify({ error: `Unknown tool: ${name}` });
    }
  } catch (error) {
    logError(`ai.vendor-tool.${name}`, error);
    return JSON.stringify({ error: 'That lookup failed. Say you could not read it just now.' });
  }
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                       */
/* -------------------------------------------------------------------------- */

export const ADMIN_TOOLS: AiTool[] = [
  {
    name: 'platform_overview',
    description:
      'Headline platform figures: revenue, orders, users, shops, products, and the moderation queues.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' } },
      additionalProperties: false,
    },
  },
  {
    name: 'platform_funnel',
    description:
      'Views, searches, searches with no results, cart adds, checkouts, orders, revenue, payment failures and abandoned carts — with the previous period for comparison. Use this for "why did X change" questions.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' } },
      additionalProperties: false,
    },
  },
  {
    name: 'platform_health',
    description:
      'System health: RLS coverage, storage buckets, scheduled job status, catalogue quality and cart recovery.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'top_shops',
    description: 'Vendor performance ranking by revenue for a window.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' }, limit: { type: 'number' } },
      additionalProperties: false,
    },
  },
  {
    name: 'top_products',
    description: 'Best-selling products across the platform for a window.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' }, limit: { type: 'number' } },
      additionalProperties: false,
    },
  },
  {
    name: 'sales_series',
    description: 'Daily platform revenue and order counts, for trend questions.',
    parameters: {
      type: 'object',
      properties: { days: { type: 'number' } },
      additionalProperties: false,
    },
  },
];

export async function runAdminTool(
  name: string,
  input: Record<string, unknown>,
  trace: ToolTraceEntry[],
): Promise<string> {
  try {
    const supabase = await createClient();
    const days = Math.min(Math.max(Number(input.days) || 7, 1), 365);
    const from = new Date(Date.now() - days * 86400000).toISOString();
    const to = new Date().toISOString();
    const limit = Math.min(Number(input.limit) || 10, 25);

    switch (name) {
      case 'platform_overview': {
        const { data, error } = await supabase.rpc('admin_dashboard_stats', {
          p_from: from,
          p_to: to,
        });
        if (error) throw error;
        trace.push({ tool: name, summary: `Read platform figures for ${days} days` });
        return compact({ window_days: days, ...(data as object) });
      }

      case 'platform_funnel': {
        const { data, error } = await supabase.rpc('platform_funnel', { p_days: days });
        if (error) throw error;
        trace.push({ tool: name, summary: `Compared the funnel against the previous ${days} days` });
        return compact(data);
      }

      case 'platform_health': {
        const { data, error } = await supabase.rpc('system_health');
        if (error) throw error;
        trace.push({ tool: name, summary: 'Ran the system health probe' });
        return compact(data);
      }

      case 'top_shops': {
        const { data, error } = await supabase.rpc('admin_top_shops', {
          p_from: from,
          p_to: to,
          p_limit: limit,
        });
        if (error) throw error;
        trace.push({ tool: name, summary: 'Ranked vendors by revenue', count: (data ?? []).length });
        return compact(data);
      }

      case 'top_products': {
        const { data, error } = await supabase.rpc('admin_top_products', {
          p_from: from,
          p_to: to,
          p_limit: limit,
        });
        if (error) throw error;
        trace.push({ tool: name, summary: 'Ranked products by revenue', count: (data ?? []).length });
        return compact(data);
      }

      case 'sales_series': {
        const { data, error } = await supabase.rpc('admin_sales_series', {
          p_from: from,
          p_to: to,
        });
        if (error) throw error;
        trace.push({ tool: name, summary: `Read the daily revenue trend over ${days} days` });
        return compact(data);
      }

      default:
        return JSON.stringify({ error: `Unknown tool: ${name}` });
    }
  } catch (error) {
    logError(`ai.admin-tool.${name}`, error);
    return JSON.stringify({ error: 'That lookup failed. Say you could not read it just now.' });
  }
}
