import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import type { PayoutStatus } from '@/lib/actions/payouts';

export interface VendorBalance {
  shop_id: string;
  available: number;
  pending: number;
  in_payout: number;
  lifetime_gross: number;
  lifetime_commission: number;
  lifetime_net: number;
  next_available_at: string | null;
  currency: string;
}

export interface EarningRow {
  id: string;
  kind: 'sale' | 'refund' | 'adjustment';
  gross: number;
  commission: number;
  commission_rate: number;
  net: number;
  available_at: string;
  created_at: string;
  note: string | null;
  payout_id: string | null;
  order: { order_number: string } | null;
}

export interface PayoutRow {
  id: string;
  payout_number: string;
  shop_id: string;
  status: PayoutStatus;
  amount: number;
  earning_count: number;
  method: string | null;
  destination: Record<string, string>;
  reference: string | null;
  note: string | null;
  requested_at: string;
  settled_at: string | null;
  shop?: { name: string; slug: string } | null;
}

/** RLS decides the rows: a vendor sees their own, an admin sees every shop's. */
export async function getVendorBalance(shopId?: string): Promise<VendorBalance | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('vendor_balance', { p_shop_id: shopId ?? null });
  if (error) {
    logError('queries.vendorBalance', error, { shopId });
    return null;
  }
  return data as unknown as VendorBalance;
}

export async function listEarnings(limit = 100): Promise<EarningRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('vendor_earnings')
    .select(
      'id, kind, gross, commission, commission_rate, net, available_at, created_at, note, payout_id, order:orders(order_number)',
    )
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logError('queries.listEarnings', error);
    return [];
  }
  return (data ?? []) as unknown as EarningRow[];
}

export async function listPayouts(limit = 100): Promise<PayoutRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('payouts')
    .select(
      'id, payout_number, shop_id, status, amount, earning_count, method, destination, reference, note, requested_at, settled_at, shop:shops(name, slug)',
    )
    .order('requested_at', { ascending: false })
    .limit(limit);
  if (error) {
    logError('queries.listPayouts', error);
    return [];
  }
  return (data ?? []) as unknown as PayoutRow[];
}

export interface PayoutOverview {
  owed_now: number;
  held: number;
  requested: number;
  approved: number;
  paid_total: number;
  commission_earned: number;
  pending_count: number;
  shops: { id: string; name: string; slug: string; commission_rate: number; available: number; held: number }[];
}

export async function getPayoutOverview(): Promise<PayoutOverview | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('payout_overview');
  if (error) {
    logError('queries.payoutOverview', error);
    return null;
  }
  return data as unknown as PayoutOverview;
}
