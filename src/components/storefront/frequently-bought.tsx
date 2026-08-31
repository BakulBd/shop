'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ImageOff, Plus, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { addToCart } from '@/lib/actions/cart';
import { addToGuestCart } from '@/lib/guest-cart';
import { useAuth } from '@/components/auth-context';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

export interface BundleItem {
  id: string;
  name: string;
  slug: string;
  price: number;
  compare_at_price: number | null;
  image_url: string | null;
  stock_quantity: number;
  has_variants: boolean;
  shop_name: string;
}

/**
 * "Frequently bought together" — drawn from real co-purchase data, not a guess.
 *
 * The anchor product is always included and cannot be unticked; the suggestions
 * can be toggled, and the bundle is added in one action. Items that need a
 * variant chosen link to their own page instead, because adding them blind
 * would put the wrong option in the cart.
 */
/** Wording per data source — never claim co-purchase data we do not have. */
const COPY = {
  copurchase: {
    title: 'Frequently bought together',
    description: 'Based on what other shoppers ordered in the same basket.',
  },
  category: {
    title: 'Goes well with this',
    description: 'Popular products in the same category.',
  },
  shop: {
    title: 'Complete the set',
    description: 'More from this shop, so it ships together.',
  },
} as const;

export function FrequentlyBoughtTogether({
  anchor,
  suggestions,
  currency,
  source = 'copurchase',
}: {
  anchor: BundleItem;
  suggestions: BundleItem[];
  currency: CurrencyConfig;
  source?: keyof typeof COPY;
}) {
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  const addable = suggestions.filter((s) => !s.has_variants && s.stock_quantity > 0);
  const [selected, setSelected] = React.useState<Set<string>>(
    () => new Set(addable.map((s) => s.id)),
  );
  const [pending, setPending] = React.useState(false);

  if (!suggestions.length) return null;

  const chosen = [anchor, ...suggestions.filter((s) => selected.has(s.id))];
  const total = chosen.reduce((sum, item) => sum + Number(item.price), 0);
  const wasTotal = chosen.reduce(
    (sum, item) => sum + Number(item.compare_at_price ?? item.price),
    0,
  );
  const saving = wasTotal - total;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function addBundle() {
    if (pending) return;

    // The anchor may itself need a variant; the purchase panel handles that.
    const items = suggestions.filter((s) => selected.has(s.id) && !s.has_variants);
    if (!items.length) {
      toast.error('Choose at least one item to add.');
      return;
    }

    if (!isAuthenticated) {
      for (const item of items) addToGuestCart(item.id, null, 1);
      toast.success(`${items.length} item${items.length === 1 ? '' : 's'} added to your cart`);
      return;
    }

    setPending(true);
    try {
      let added = 0;
      for (const item of items) {
        const result = await addToCart({ product_id: item.id, quantity: 1 });
        if (result.ok) added += 1;
        else toast.error(`${item.name}: ${result.error}`);
      }
      if (added > 0) {
        toast.success(`${added} item${added === 1 ? '' : 's'} added to your cart`, {
          action: { label: 'View cart', onClick: () => router.push('/cart') },
        });
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-xl border bg-card p-5" aria-labelledby="fbt-heading">
      <h2 id="fbt-heading" className="font-display text-base font-semibold">
        {COPY[source].title}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{COPY[source].description}</p>

      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-center">
        {/* Visual bundle */}
        <div className="flex flex-wrap items-center gap-2">
          {chosen.map((item, i) => (
            <React.Fragment key={item.id}>
              {i > 0 && <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <div className="relative size-16 shrink-0 overflow-hidden rounded-lg border bg-muted sm:size-20">
                {item.image_url ? (
                  <Image src={item.image_url} alt="" fill sizes="80px" className="object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center">
                    <ImageOff className="size-4 text-muted-foreground/40" aria-hidden="true" />
                  </span>
                )}
              </div>
            </React.Fragment>
          ))}
        </div>

        <div className="lg:ml-auto lg:text-right">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Total for {chosen.length} item{chosen.length === 1 ? '' : 's'}
          </p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {formatMoney(total, currency)}
          </p>
          {saving > 0 && (
            <p className="text-xs font-medium text-success">
              You save {formatMoney(saving, currency)}
            </p>
          )}
          <Button
            className="mt-2 w-full lg:w-auto"
            onClick={addBundle}
            loading={pending}
            loadingText="Adding…"
            disabled={addable.length === 0}
          >
            <ShoppingBag className="size-4" />
            Add {selected.size} to cart
          </Button>
        </div>
      </div>

      <ul className="mt-5 space-y-2.5 border-t pt-4">
        <li className="flex items-start gap-2.5">
          <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <span className="font-medium">This item: </span>
            {anchor.name}
          </div>
          <span className="shrink-0 text-sm tabular-nums">{formatMoney(anchor.price, currency)}</span>
        </li>

        {suggestions.map((item) => {
          const unavailable = item.has_variants || item.stock_quantity <= 0;
          return (
            <li key={item.id} className="flex items-start gap-2.5">
              <Checkbox
                id={`fbt-${item.id}`}
                checked={selected.has(item.id)}
                onCheckedChange={() => toggle(item.id)}
                disabled={unavailable || pending}
                className="mt-0.5"
              />
              <label
                htmlFor={`fbt-${item.id}`}
                className={cn('min-w-0 flex-1 text-sm', unavailable && 'text-muted-foreground')}
              >
                <Link href={`/products/${item.slug}`} className="hover:text-primary">
                  {item.name}
                </Link>
                {item.has_variants && (
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    (choose an option on its page)
                  </span>
                )}
                {!item.has_variants && item.stock_quantity <= 0 && (
                  <span className="ml-1.5 text-xs text-destructive">(out of stock)</span>
                )}
              </label>
              <span className="shrink-0 text-sm tabular-nums">
                {formatMoney(item.price, currency)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
