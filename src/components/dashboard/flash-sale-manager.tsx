'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flame, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import {
  addFlashSaleItem, createFlashSale, removeFlashSaleItem, setFlashSaleStatus,
} from '@/lib/actions/flash-sales';
import type { Campaign } from '@/lib/queries/flash-sales';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDateTime } from '@/lib/utils';
import { Countdown } from '@/components/storefront/countdown';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const TONE: Record<Campaign['status'], 'success' | 'destructive' | 'muted' | 'default'> = {
  draft: 'muted',
  scheduled: 'default',
  live: 'success',
  ended: 'muted',
  cancelled: 'destructive',
};

/**
 * Running campaigns.
 *
 * The "was" price is never an input on this form. It is read from the product's
 * current price when an item is added, which is what stops a campaign inventing
 * a higher former price to make the discount look bigger.
 */
export function FlashSaleManager({
  campaigns,
  products,
  currency,
}: {
  campaigns: Campaign[];
  products: { id: string; name: string; price: number }[];
  currency: CurrencyConfig;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [form, setForm] = React.useState({ title: '', subtitle: '', startsAt: '', endsAt: '' });
  const [adding, setAdding] = React.useState<Record<string, { productId: string; price: string; limit: string }>>({});

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) {
    setPending(key);
    const result = await fn();
    setPending(null);
    if (result.ok) {
      toast.success(result.message ?? 'Done');
      router.refresh();
      return true;
    }
    toast.error(result.error ?? 'That did not work.');
    return false;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Flame className="size-4 text-destructive" /> New campaign
          </CardTitle>
          <CardDescription>
            A campaign discounts real products for a real window. The price changes at checkout
            too, and reverts the moment it ends — a shopper holding a stale page pays full price.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setCreating(true);
              const ok = await run('create', () => createFlashSale(form));
              setCreating(false);
              if (ok) setForm({ title: '', subtitle: '', startsAt: '', endsAt: '' });
            }}
          >
            <div className="sm:col-span-2">
              <Label htmlFor="fs-title">Title</Label>
              <Input
                id="fs-title" value={form.title} required maxLength={120} className="mt-1.5"
                placeholder="Weekend audio sale"
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="fs-sub">Subtitle (optional)</Label>
              <Input
                id="fs-sub" value={form.subtitle} maxLength={200} className="mt-1.5"
                onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="fs-start">Starts</Label>
              <Input
                id="fs-start" type="datetime-local" value={form.startsAt} required className="mt-1.5"
                onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="fs-end">Ends</Label>
              <Input
                id="fs-end" type="datetime-local" value={form.endsAt} required className="mt-1.5"
                onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={creating}>
                {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Create as draft
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {campaigns.map((campaign) => {
        const draft = adding[campaign.id] ?? { productId: '', price: '', limit: '' };
        const running = campaign.status === 'live';

        return (
          <Card key={campaign.id}>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div className="min-w-0">
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  {campaign.title}
                  <Badge variant={TONE[campaign.status]}>{campaign.status}</Badge>
                  {campaign.shop && <Badge variant="muted">{campaign.shop.name}</Badge>}
                </CardTitle>
                <CardDescription>
                  {formatDateTime(campaign.starts_at)} → {formatDateTime(campaign.ends_at)}
                  {running && (
                    <>
                      {' · ends in '}
                      <Countdown endsAt={campaign.ends_at} className="font-medium" />
                    </>
                  )}
                </CardDescription>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                {campaign.status === 'draft' && (
                  <>
                    <Button size="sm" disabled={pending === campaign.id}
                      onClick={() => void run(campaign.id, () => setFlashSaleStatus(campaign.id, 'scheduled'))}>
                      Schedule
                    </Button>
                    <Button size="sm" variant="outline" disabled={pending === campaign.id}
                      onClick={() => void run(campaign.id, () => setFlashSaleStatus(campaign.id, 'live'))}>
                      Start now
                    </Button>
                  </>
                )}
                {(campaign.status === 'scheduled' || running) && (
                  <Button size="sm" variant="outline" className="text-destructive"
                    disabled={pending === campaign.id}
                    onClick={() => void run(campaign.id, () => setFlashSaleStatus(campaign.id, 'cancelled'))}>
                    Stop
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {campaign.items.length > 0 && (
                <ul className="divide-y rounded-lg border">
                  {campaign.items.map((item) => {
                    const off = Math.round(
                      ((item.original_price - item.sale_price) / item.original_price) * 100,
                    );
                    return (
                      <li key={item.id} className="flex flex-wrap items-center gap-3 p-3">
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-1 text-sm font-medium">
                            {item.product?.name ?? 'Product removed'}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {formatMoney(item.sale_price, currency)} from{' '}
                            <span className="line-through">
                              {formatMoney(item.original_price, currency)}
                            </span>{' '}
                            · −{off}%
                            {item.quantity_limit !== null && (
                              <> · {item.sold_count}/{item.quantity_limit} sold at this price</>
                            )}
                          </span>
                        </span>
                        <Button
                          size="icon-sm" variant="ghost"
                          aria-label={`Remove ${item.product?.name ?? 'item'}`}
                          className="text-muted-foreground hover:text-destructive"
                          disabled={pending === item.id}
                          onClick={() => void run(item.id, () => removeFlashSaleItem(item.id))}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {campaign.status !== 'ended' && campaign.status !== 'cancelled' && (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const ok = await run(`add-${campaign.id}`, () =>
                      addFlashSaleItem({
                        flashSaleId: campaign.id,
                        productId: draft.productId,
                        salePrice: Number(draft.price),
                        quantityLimit: draft.limit ? Number(draft.limit) : null,
                      }),
                    );
                    if (ok) {
                      setAdding((a) => ({ ...a, [campaign.id]: { productId: '', price: '', limit: '' } }));
                    }
                  }}
                >
                  <div className="min-w-[12rem] flex-1">
                    <Label htmlFor={`p-${campaign.id}`} className="text-xs">Product</Label>
                    <Select
                      value={draft.productId}
                      onValueChange={(v) =>
                        setAdding((a) => ({ ...a, [campaign.id]: { ...draft, productId: v } }))
                      }
                    >
                      <SelectTrigger id={`p-${campaign.id}`} className="mt-1"><SelectValue placeholder="Choose" /></SelectTrigger>
                      <SelectContent>
                        {products.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name} — {formatMoney(product.price, currency)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-32">
                    <Label htmlFor={`sp-${campaign.id}`} className="text-xs">Sale price</Label>
                    <Input
                      id={`sp-${campaign.id}`} type="number" min={1} required className="mt-1"
                      value={draft.price}
                      onChange={(e) => setAdding((a) => ({ ...a, [campaign.id]: { ...draft, price: e.target.value } }))}
                    />
                  </div>
                  <div className="w-32">
                    <Label htmlFor={`ql-${campaign.id}`} className="text-xs">Unit cap</Label>
                    <Input
                      id={`ql-${campaign.id}`} type="number" min={1} className="mt-1" placeholder="No cap"
                      value={draft.limit}
                      onChange={(e) => setAdding((a) => ({ ...a, [campaign.id]: { ...draft, limit: e.target.value } }))}
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={!draft.productId || !draft.price}>
                    <Plus className="size-4" /> Add
                  </Button>
                </form>
              )}

              <p className="text-xs text-muted-foreground">
                The struck-through price is read from the product when you add it — it is a price
                that was really charged, not a figure typed in.{' '}
                {running && (
                  <Link href="/" className="font-medium text-foreground hover:underline">
                    See it on the storefront
                  </Link>
                )}
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
