import Link from 'next/link';
import type { Metadata } from 'next';
import { ExternalLink, Percent, ShieldCheck, Store } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { getSettings } from '@/lib/config/settings';
import { formatDate } from '@/lib/utils';
import { formatMoney } from '@/lib/config/currency';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { Separator } from '@/components/ui/separator';

export const metadata: Metadata = { title: 'Settings' };

export default async function VendorSettingsPage() {
  const session = await requireVendor('/vendor/settings');

  const supabase = await createClient();
  const [{ data: shopRow }, settings] = await Promise.all([
    supabase
      .from('shops')
      .select('id, name, slug, status, commission_rate, total_sales, approved_at, created_at')
      .eq('id', session.shop!.id)
      .maybeSingle(),
    getSettings(),
  ]);

  const shop = shopRow as unknown as {
    name: string;
    slug: string;
    status: string;
    commission_rate: number;
    total_sales: number;
    approved_at: string | null;
    created_at: string;
  } | null;

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader title="Settings" description="Your shop's account, terms and platform rules." />

      <div className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="size-4" /> Shop account
            </CardTitle>
            <CardDescription>
              These values are set by the platform and cannot be changed from here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Shop name</dt>
                <dd className="mt-1 font-medium">{shop?.name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Web address</dt>
                <dd className="mt-1 font-mono text-xs">/shops/{shop?.slug}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={shop?.status ?? 'pending'} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Selling since</dt>
                <dd className="mt-1 font-medium">
                  {shop?.approved_at ? formatDate(shop.approved_at) : 'Not yet approved'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Lifetime sales</dt>
                <dd className="mt-1 font-medium">
                  {formatMoney(shop?.total_sales ?? 0, settings.currency)}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <Percent className="size-3.5" /> Commission
                </dt>
                <dd className="mt-1 font-medium">{shop?.commission_rate ?? 0}%</dd>
              </div>
            </dl>

            <Separator className="my-5" />

            <Button asChild variant="outline" size="sm">
              <Link href="/vendor/shop">Edit shop profile</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4" /> Platform rules that apply to you
            </CardTitle>
            <CardDescription>Set by the marketplace administrators.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              {[
                {
                  label: 'Product moderation',
                  value: settings.moderation.product_approval_required
                    ? 'New and edited products are reviewed before going live'
                    : 'Products go live as soon as you publish them',
                },
                {
                  label: 'Review moderation',
                  value: settings.moderation.review_approval_required
                    ? 'Customer reviews are approved before publication'
                    : 'Customer reviews publish immediately',
                },
                {
                  label: 'Vendor coupons',
                  value: settings.features.vendor_coupons
                    ? 'You can create discount codes for your shop'
                    : 'Vendor-created coupons are disabled',
                },
                {
                  label: 'Delivery fee',
                  value: `${formatMoney(settings.delivery.flat_fee, settings.currency)} base, free over ${formatMoney(settings.delivery.free_over, settings.currency)}`,
                },
                {
                  label: 'Order cancellation',
                  value: `Customers can cancel while an order is ${settings.orders.cancel_window_statuses.join(' or ')}`,
                },
              ].map((row) => (
                <div key={row.label} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="text-right font-medium sm:max-w-sm">{row.value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your public shop</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Share this link anywhere — it works for logged-out visitors and is indexed by search
              engines while your shop is active.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="rounded-md bg-muted px-2.5 py-1.5 text-xs">/shops/{shop?.slug}</code>
              <Button asChild variant="outline" size="sm">
                <Link href={`/shops/${shop?.slug}`} target="_blank">
                  <ExternalLink className="size-4" /> Open
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </VendorShell>
  );
}
