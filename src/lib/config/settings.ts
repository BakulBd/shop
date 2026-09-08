import { cache } from 'react';

import { createClient } from '@/lib/supabase/server';
import { defaultCurrency, type CurrencyConfig } from '@/lib/config/currency';

/**
 * Runtime platform configuration, read from the `settings` table.
 *
 * Business rules (delivery fees, moderation toggles, feature flags) belong to
 * the operator, not to the source code. Public keys are readable by anyone;
 * everything else is gated by RLS.
 */
export interface PlatformSettings {
  site: { name: string; tagline: string; contact_email: string; contact_phone: string; logo_url: string | null };
  currency: CurrencyConfig;
  delivery: { flat_fee: number; free_over: number; per_shop_fee: number; estimated_days: number };
  tax: { enabled: boolean; rate: number; inclusive: boolean };
  orders: {
    cancel_window_statuses: string[];
    max_items_per_order: number;
    min_order_amount: number;
    returns_enabled?: boolean;
    return_window_days?: number;
    /** When false, checkout redirects a guest to sign in. */
    guest_checkout?: boolean;
  };
  payments: {
    cod_enabled: boolean;
    online_enabled: boolean;
    /** Which registered gateway checkout offers. */
    provider: string;
    /** How long an unpaid online order holds its stock before being released. */
    payment_window_minutes: number;
  };
  registration: { customer_open: boolean; vendor_open: boolean; require_email_verification: boolean };
  moderation: { product_approval_required: boolean; review_approval_required: boolean; vendor_approval_required: boolean };
  features: { wishlist: boolean; reviews: boolean; coupons: boolean; vendor_coupons: boolean; dark_mode: boolean };
  maintenance: { enabled: boolean; message: string };
}

export const fallbackSettings: PlatformSettings = {
  site: {
    name: 'Bazario',
    tagline: 'A marketplace for every maker',
    contact_email: 'support@example.com',
    contact_phone: '',
    logo_url: null,
  },
  currency: defaultCurrency,
  delivery: { flat_fee: 60, free_over: 2000, per_shop_fee: 40, estimated_days: 3 },
  tax: { enabled: false, rate: 0, inclusive: true },
  orders: {
    cancel_window_statuses: ['pending', 'confirmed'],
    max_items_per_order: 50,
    min_order_amount: 0,
    returns_enabled: true,
    return_window_days: 14,
    guest_checkout: true,
  },
  payments: { cod_enabled: true, online_enabled: false, provider: 'piprapay', payment_window_minutes: 60 },
  registration: { customer_open: true, vendor_open: true, require_email_verification: true },
  moderation: { product_approval_required: false, review_approval_required: false, vendor_approval_required: true },
  features: { wishlist: true, reviews: true, coupons: true, vendor_coupons: true, dark_mode: true },
  maintenance: { enabled: false, message: '' },
};

export const getSettings = cache(async (): Promise<PlatformSettings> => {
  try {
    const supabase = await createClient();
    const { data } = await supabase.from('settings').select('key, value');
    if (!data?.length) return fallbackSettings;

    const merged = { ...fallbackSettings } as Record<string, unknown>;
    for (const row of data as { key: string; value: Record<string, unknown> }[]) {
      if (row.key in merged && row.value && typeof row.value === 'object') {
        merged[row.key] = { ...(merged[row.key] as object), ...row.value };
      }
    }
    return merged as unknown as PlatformSettings;
  } catch {
    // A settings outage must not take the storefront down.
    return fallbackSettings;
  }
});

export async function getCurrency(): Promise<CurrencyConfig> {
  return (await getSettings()).currency;
}
