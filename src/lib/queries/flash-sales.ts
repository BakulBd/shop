import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import type { CampaignStatus } from '@/lib/actions/flash-sales';

export interface CampaignItem {
  id: string;
  sale_price: number;
  original_price: number;
  quantity_limit: number | null;
  sold_count: number;
  product: { id: string; name: string; slug: string; price: number } | null;
}

export interface Campaign {
  id: string;
  title: string;
  subtitle: string | null;
  slug: string;
  starts_at: string;
  ends_at: string;
  status: CampaignStatus;
  shop_id: string | null;
  shop: { name: string } | null;
  items: CampaignItem[];
}

/** RLS scopes it: a vendor sees their own campaigns, an admin sees every one. */
export async function listCampaigns(limit = 50): Promise<Campaign[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('flash_sales')
    .select(
      'id, title, subtitle, slug, starts_at, ends_at, status, shop_id, shop:shops(name), ' +
        'items:flash_sale_items(id, sale_price, original_price, quantity_limit, sold_count, ' +
        'product:products(id, name, slug, price))',
    )
    .order('starts_at', { ascending: false })
    .limit(limit);

  if (error) {
    logError('queries.listCampaigns', error);
    return [];
  }
  return (data ?? []) as unknown as Campaign[];
}
