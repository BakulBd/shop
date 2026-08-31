'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle, BookmarkPlus, ImageOff, Loader2, Minus, Plus, TrendingDown, TrendingUp,
  Trash2, Undo2,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { removeCartItem, setSavedForLater, updateCartItem } from '@/lib/actions/cart';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { CartLine } from '@/lib/queries/cart';

export function CartItemRow({
  line,
  currency,
  saved = false,
}: {
  line: CartLine;
  currency: CurrencyConfig;
  saved?: boolean;
}) {
  const router = useRouter();
  const [quantity, setQuantity] = React.useState(line.quantity);
  const [pending, setPending] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState(false);

  React.useEffect(() => setQuantity(line.quantity), [line.quantity]);

  async function changeQuantity(next: number) {
    if (next === quantity || pending) return;
    const previous = quantity;
    setQuantity(next); // optimistic
    setPending(true);

    const result = await updateCartItem(line.id, next);
    if (!result.ok) {
      setQuantity(previous);
      toast.error(result.error);
    } else {
      router.refresh();
    }
    setPending(false);
  }

  async function remove() {
    setPending(true);
    const result = await removeCartItem(line.id);
    if (result.ok) {
      toast.success('Removed from your cart');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  async function toggleSaved() {
    setPending(true);
    const result = await setSavedForLater(line.id, !saved);
    if (result.ok) {
      toast.success(result.message ?? 'Updated');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  const maxQuantity =
    line.product.track_inventory && !line.product.allow_backorder
      ? Math.max(line.variant?.stock_quantity ?? line.product.stock_quantity, 1)
      : 999;

  return (
    <li className={cn('flex gap-3 py-4 sm:gap-4', pending && 'opacity-60')}>
      <Link
        href={`/products/${line.product.slug}`}
        className="relative size-20 shrink-0 overflow-hidden rounded-lg border bg-muted sm:size-24"
      >
        {line.product.image_url ? (
          <Image src={line.product.image_url} alt="" fill sizes="96px" className="object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center">
            <ImageOff className="size-5 text-muted-foreground/40" aria-hidden="true" />
          </span>
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/products/${line.product.slug}`}
              className="line-clamp-2 text-sm font-medium hover:text-primary"
            >
              {line.product.name}
            </Link>
            {line.variant && (
              <p className="mt-0.5 text-xs text-muted-foreground">{line.variant.name}</p>
            )}
            <p className="mt-1 text-sm text-muted-foreground">
              {formatMoney(line.unit_price, currency)} each
            </p>
          </div>

          <p className="shrink-0 font-display text-sm font-semibold tabular-nums">
            {formatMoney(line.line_total, currency)}
          </p>
        </div>

        {line.issue && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-destructive">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {line.issue}
          </p>
        )}

        {/* The shopper is charged the current catalogue price, so say so. */}
        {line.price_change && (
          <p
            className={cn(
              'mt-2 flex items-start gap-1.5 text-xs',
              line.price_change.direction === 'down' ? 'text-success' : 'text-warning',
            )}
          >
            {line.price_change.direction === 'down' ? (
              <TrendingDown className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <TrendingUp className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            )}
            Price {line.price_change.direction === 'down' ? 'dropped' : 'went up'} from{' '}
            {formatMoney(line.price_change.from, currency)} since you added this.
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
          {!saved && (
            <div className="inline-flex items-center rounded-lg border">
              <button
                type="button"
                onClick={() => changeQuantity(Math.max(1, quantity - 1))}
                disabled={pending || quantity <= 1}
                className="rounded-l-lg p-2 transition-colors hover:bg-muted disabled:opacity-40"
                aria-label="Decrease quantity"
              >
                <Minus className="size-3" />
              </button>
              <span className="w-9 border-x py-1.5 text-center text-sm font-medium tabular-nums">
                {pending ? <Loader2 className="mx-auto size-3 animate-spin" /> : quantity}
              </span>
              <button
                type="button"
                onClick={() => changeQuantity(Math.min(maxQuantity, quantity + 1))}
                disabled={pending || quantity >= maxQuantity}
                className="rounded-r-lg p-2 transition-colors hover:bg-muted disabled:opacity-40"
                aria-label="Increase quantity"
              >
                <Plus className="size-3" />
              </button>
            </div>
          )}

          <Button variant="ghost" size="sm" onClick={toggleSaved} disabled={pending}>
            {saved ? <Undo2 className="size-3.5" /> : <BookmarkPlus className="size-3.5" />}
            {saved ? 'Move to cart' : 'Save for later'}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmRemove(true)}
            disabled={pending}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" />
            Remove
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove this item?"
        description={
          <>
            <span className="font-medium text-foreground">{line.product.name}</span> will be removed
            from your cart. You can add it again from the product page at any time.
          </>
        }
        confirmLabel="Remove"
        destructive
        onConfirm={remove}
      />
    </li>
  );
}
