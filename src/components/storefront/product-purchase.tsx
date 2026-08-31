'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { BellRing, Check, Loader2, Minus, Plus, ShoppingBag, Zap } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { addToCart, subscribeToStock } from '@/lib/actions/cart';
import { addToGuestCart } from '@/lib/guest-cart';
import { useAuth } from '@/components/auth-context';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Price } from '@/components/ui/price';
import { WishlistButton } from '@/components/storefront/wishlist-button';
import type { CurrencyConfig } from '@/lib/config/currency';
import type { ProductVariant } from '@/types/database';

interface ProductPurchaseProps {
  productId: string;
  productName: string;
  basePrice: number;
  baseCompareAt: number | null;
  baseStock: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  lowStockThreshold: number;
  variants: ProductVariant[];
  currency: CurrencyConfig;
  wishlisted: boolean;
  onVariantImageChange?: (url: string | null) => void;
}

/**
 * Variant picker + quantity + add to cart.
 *
 * Everything shown here is re-validated server-side: `add_to_cart()` checks
 * visibility, stock and that a variant was chosen when one is required.
 */
export function ProductPurchase({
  productId,
  productName,
  basePrice,
  baseCompareAt,
  baseStock,
  trackInventory,
  allowBackorder,
  lowStockThreshold,
  variants,
  currency,
  wishlisted,
  onVariantImageChange,
}: ProductPurchaseProps) {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [variantId, setVariantId] = React.useState<string | null>(
    variants.length === 1 ? variants[0].id : null,
  );
  const [quantity, setQuantity] = React.useState(1);
  const [pending, setPending] = React.useState<'cart' | 'buy' | 'notify' | null>(null);
  const [notified, setNotified] = React.useState(false);

  const selected = variants.find((v) => v.id === variantId) ?? null;
  const price = selected ? Number(selected.price) : basePrice;
  const compareAt = selected ? selected.compare_at_price : baseCompareAt;
  const stock = selected ? selected.stock_quantity : baseStock;
  const needsVariant = variants.length > 0 && !variantId;
  const soldOut = trackInventory && !allowBackorder && stock <= 0;
  const lowStock = trackInventory && stock > 0 && stock <= lowStockThreshold;
  const maxQuantity = trackInventory && !allowBackorder ? Math.max(stock, 1) : 999;

  React.useEffect(() => {
    onVariantImageChange?.(selected?.image_url ?? null);
  }, [selected, onVariantImageChange]);

  React.useEffect(() => {
    if (quantity > maxQuantity) setQuantity(maxQuantity);
  }, [maxQuantity, quantity]);

  /** Groups variant attributes into pickable option rows (Size, Colour, …). */
  const optionGroups = React.useMemo(() => {
    const groups = new Map<string, Set<string>>();
    for (const variant of variants) {
      for (const [key, value] of Object.entries(variant.attributes ?? {})) {
        if (!groups.has(key)) groups.set(key, new Set());
        groups.get(key)!.add(String(value));
      }
    }
    return [...groups.entries()].map(([name, values]) => ({ name, values: [...values] }));
  }, [variants]);

  async function handleAdd(mode: 'cart' | 'buy') {
    if (pending) return;
    if (needsVariant) {
      toast.error('Choose an option first.');
      return;
    }

    // Guests keep a local basket; it is re-priced and re-validated server-side
    // whenever it is rendered, and merged into their cart at sign-in.
    if (!isAuthenticated) {
      addToGuestCart(productId, variantId, quantity);
      if (mode === 'buy') {
        router.push('/login?next=%2Fcheckout');
      } else {
        toast.success('Added to your cart', {
          description: `${quantity} × ${productName}`,
          action: { label: 'View cart', onClick: () => router.push('/cart') },
        });
      }
      return;
    }

    setPending(mode);
    try {
      const result = await addToCart({ product_id: productId, variant_id: variantId, quantity });
      if (!result.ok) {
        toast.error(result.error, {
          action: /sign in/i.test(result.error)
            ? { label: 'Sign in', onClick: () => router.push('/login?next=/cart') }
            : undefined,
        });
        return;
      }

      if (mode === 'buy') {
        router.push('/checkout');
      } else {
        toast.success('Added to your cart', {
          description: `${quantity} × ${productName}`,
          action: { label: 'View cart', onClick: () => router.push('/cart') },
        });
        router.refresh();
      }
    } finally {
      setPending(null);
    }
  }

  async function handleNotify() {
    setPending('notify');
    try {
      const result = await subscribeToStock(productId, variantId);
      if (result.ok) {
        setNotified(true);
        toast.success(result.message ?? 'We will let you know.');
      } else {
        toast.error(result.error, {
          action: /sign in/i.test(result.error)
            ? { label: 'Sign in', onClick: () => router.push('/login') }
            : undefined,
        });
      }
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Price amount={price} compareAt={compareAt} currency={currency} size="xl" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {soldOut ? (
            <Badge variant="destructive">Out of stock</Badge>
          ) : lowStock ? (
            <Badge variant="warning">Only {stock} left</Badge>
          ) : (
            <Badge variant="success">In stock</Badge>
          )}
          {!trackInventory && <Badge variant="muted">Made to order</Badge>}
        </div>
      </div>

      {optionGroups.length > 0 && (
        <div className="space-y-4">
          {optionGroups.map((group) => (
            <fieldset key={group.name}>
              <legend className="mb-2 text-sm font-medium">
                {group.name}
                {selected && (
                  <span className="ml-1.5 font-normal text-muted-foreground">
                    {String(selected.attributes?.[group.name] ?? '')}
                  </span>
                )}
              </legend>
              <div className="flex flex-wrap gap-2">
                {group.values.map((value) => {
                  // Find a variant that matches this value plus whatever else
                  // is already chosen, so options narrow as you pick.
                  const match = variants.find((v) => {
                    if (String(v.attributes?.[group.name]) !== value) return false;
                    if (!selected) return true;
                    return Object.entries(selected.attributes ?? {}).every(
                      ([k, val]) => k === group.name || String(v.attributes?.[k]) === String(val),
                    );
                  });
                  const fallback = variants.find(
                    (v) => String(v.attributes?.[group.name]) === value,
                  );
                  const target = match ?? fallback;
                  const active = selected && String(selected.attributes?.[group.name]) === value;
                  const unavailable = !target || (target.stock_quantity <= 0 && !allowBackorder);

                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => target && setVariantId(target.id)}
                      disabled={!target}
                      aria-pressed={Boolean(active)}
                      className={cn(
                        'relative rounded-lg border px-3.5 py-2 text-sm font-medium transition-all',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-input hover:border-primary/40',
                        unavailable && 'text-muted-foreground line-through opacity-60',
                      )}
                    >
                      {value}
                      {active && <Check className="ml-1.5 inline size-3.5" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {needsVariant && (
            <p className="text-xs text-muted-foreground">Choose an option to continue.</p>
          )}
        </div>
      )}

      {!soldOut && (
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">Quantity</span>
          <div className="inline-flex items-center rounded-lg border">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              className="rounded-l-lg p-2.5 transition-colors hover:bg-muted disabled:opacity-40"
              aria-label="Decrease quantity"
            >
              <Minus className="size-3.5" />
            </button>
            <input
              type="number"
              min={1}
              max={maxQuantity}
              value={quantity}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next)) setQuantity(Math.min(Math.max(1, next), maxQuantity));
              }}
              className="no-spinner w-12 border-x bg-transparent py-2 text-center text-sm font-medium tabular-nums focus:outline-none"
              aria-label="Quantity"
            />
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
              disabled={quantity >= maxQuantity}
              className="rounded-r-lg p-2.5 transition-colors hover:bg-muted disabled:opacity-40"
              aria-label="Increase quantity"
            >
              <Plus className="size-3.5" />
            </button>
          </div>
          {trackInventory && stock > 0 && (
            <span className="text-xs text-muted-foreground">{stock} available</span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        {soldOut ? (
          <Button
            size="lg"
            variant={notified ? 'outline' : 'default'}
            className="flex-1"
            onClick={handleNotify}
            disabled={notified || pending === 'notify'}
          >
            {pending === 'notify' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : notified ? (
              <Check className="size-4" />
            ) : (
              <BellRing className="size-4" />
            )}
            {notified ? 'We will notify you' : 'Notify me when available'}
          </Button>
        ) : (
          <>
            <Button
              size="lg"
              variant="outline"
              className="flex-1"
              onClick={() => handleAdd('cart')}
              disabled={pending !== null || needsVariant}
            >
              {pending === 'cart' ? <Loader2 className="size-4 animate-spin" /> : <ShoppingBag className="size-4" />}
              Add to cart
            </Button>
            <Button
              size="lg"
              className="flex-1"
              onClick={() => handleAdd('buy')}
              disabled={pending !== null || needsVariant}
            >
              {pending === 'buy' ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
              Buy now
            </Button>
          </>
        )}
        <WishlistButton productId={productId} initialSaved={wishlisted} withLabel className="justify-center sm:w-auto" />
      </div>
    </div>
  );
}
