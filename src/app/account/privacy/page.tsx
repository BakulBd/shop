import Link from 'next/link';
import type { Metadata } from 'next';
import { Bell, ShieldCheck } from 'lucide-react';

import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { isAiConfigured } from '@/lib/ai/client';
import { PageHeader } from '@/components/dashboard/shell';
import { PrivacyControls } from '@/components/ai/privacy-controls';
import { PriceAlertList } from '@/components/ai/price-alert-list';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AgentPermissions, PrivacySettings } from '@/lib/actions/privacy';

export const metadata: Metadata = { title: 'Privacy & AI' };

export default async function PrivacyPage() {
  await requireUser('/account/privacy');
  const supabase = await createClient();

  const [prefs, perms, alerts, settings] = await Promise.all([
    supabase
      .from('shopper_preferences')
      .select('personalization_on, recently_viewed_on, price_alerts_on, marketing_on')
      .maybeSingle(),
    supabase.rpc('agent_permissions_for_me'),
    supabase
      .from('price_alerts')
      .select('id, target_price, price_at_creation, notified_at, created_at, product:products(id, name, slug, price)')
      .order('created_at', { ascending: false }),
    getSettings(),
  ]);

  const initialSettings: PrivacySettings = {
    personalization_on: true,
    recently_viewed_on: true,
    price_alerts_on: true,
    marketing_on: false,
    ...((prefs.data as Partial<PrivacySettings> | null) ?? {}),
  };

  const initialPermissions: AgentPermissions = {
    can_search: true,
    can_compare: true,
    can_add_to_cart: false,
    can_track_prices: true,
    can_place_orders: false,
    can_use_saved_payment: false,
    ...((perms.data as Partial<AgentPermissions> | null) ?? {}),
  };

  return (
    <>
      <PageHeader
        title="Privacy & AI"
        description="What we remember, what the assistant may do, and how to clear it."
      />

      <div className="mb-6 flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Your addresses, cart, orders and notifications are readable only by you — that is enforced
          in the database, not just in this website. The{' '}
          <Link href="/trust" className="font-medium text-foreground hover:underline">
            trust centre
          </Link>{' '}
          explains exactly how.
        </p>
      </div>

      <PrivacyControls
        initialSettings={initialSettings}
        initialPermissions={initialPermissions}
        aiEnabled={isAiConfigured()}
      />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="size-4" /> Price alerts
          </CardTitle>
          <CardDescription>
            Products you are watching. We notify you the moment one reaches your target.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PriceAlertList
            alerts={(alerts.data ?? []).map((row) => {
              const alert = row as unknown as {
                id: string;
                target_price: number;
                price_at_creation: number;
                notified_at: string | null;
                created_at: string;
                product: { id: string; name: string; slug: string; price: number } | null;
              };
              return {
                id: alert.id,
                targetPrice: Number(alert.target_price),
                startingPrice: Number(alert.price_at_creation),
                currentPrice: alert.product ? Number(alert.product.price) : null,
                notified: Boolean(alert.notified_at),
                created: formatDate(alert.created_at),
                productName: alert.product?.name ?? 'Product no longer listed',
                productSlug: alert.product?.slug ?? null,
                formattedTarget: formatMoney(alert.target_price, settings.currency),
                formattedCurrent: alert.product
                  ? formatMoney(alert.product.price, settings.currency)
                  : '—',
              };
            })}
          />
        </CardContent>
      </Card>
    </>
  );
}
