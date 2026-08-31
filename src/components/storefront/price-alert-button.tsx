'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { setPriceAlert } from '@/lib/actions/privacy';
import { useAuth } from '@/components/auth-context';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

/**
 * Price watch.
 *
 * The target is checked against the live price server-side — a target at or
 * above the current price is rejected there, not here, so the suggestion below
 * is only a convenience. Notification happens from the database when a vendor
 * lowers the price, which means it works whether or not the shopper is online.
 */
export function PriceAlertButton({
  productId,
  productName,
  currentPrice,
  currency,
  className,
}: {
  productId: string;
  productName: string;
  currentPrice: number;
  currency: CurrencyConfig;
  className?: string;
}) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  // A 10% drop is the default because it is a target worth waiting for; the
  // shopper can set anything below the current price.
  const suggested = Math.max(1, Math.floor(currentPrice * 0.9));
  const [target, setTarget] = React.useState(String(suggested));

  function onOpen() {
    if (!isAuthenticated) {
      router.push(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    setTarget(String(suggested));
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await setPriceAlert(productId, Number(target));
    setPending(false);

    if (result.ok) {
      toast.success('Price alert set', {
        description: `We will notify you when ${productName} reaches ${formatMoney(Number(target), currency)}.`,
      });
      setOpen(false);
    } else {
      toast.error(result.error);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={onOpen} className={className}>
        <Bell className="size-4" />
        Watch price
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>Watch this price</DialogTitle>
              <DialogDescription>
                {productName} is {formatMoney(currentPrice, currency)} today. Tell us your number
                and we will send a notification the moment it drops to it.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4">
              <Label htmlFor="price-target">Notify me at or below</Label>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="text-muted-foreground">{currency.symbol}</span>
                <Input
                  id="price-target"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={Math.max(1, Math.floor(currentPrice - 1))}
                  step="1"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  required
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Must be below the current price. We check on every price change — you do not need
                to keep the page open.
              </p>
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="size-4 animate-spin" />}
                Set alert
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
