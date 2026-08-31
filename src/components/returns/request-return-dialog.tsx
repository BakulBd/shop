'use client';

import * as React from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Loader2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { requestReturn, type ReturnReason } from '@/lib/actions/returns';
import type { Returnable } from '@/lib/queries/returns';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { RETURN_REASONS, ineligibleMessage } from '@/components/returns/return-labels';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

/**
 * Requesting a return.
 *
 * The running total shown here is a *preview*. It is computed from the same
 * per-line snapshot the server uses, but the figure that matters is the one
 * `request_return()` calculates — a shopper who tampers with this form gets the
 * catalogue's answer, not their own.
 */
export function RequestReturnDialog({
  orderShopId,
  shopName,
  returnable,
  currency,
}: {
  orderShopId: string;
  shopName: string;
  returnable: Returnable;
  currency: CurrencyConfig;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [reason, setReason] = React.useState<ReturnReason | ''>('');
  const [details, setDetails] = React.useState('');
  const [selected, setSelected] = React.useState<Record<string, number>>({});

  const lines = returnable.items.filter((item) => item.returnable > 0);

  if (!returnable.eligible || !lines.length) {
    // Silence is confusing on an order that simply aged out, so say why.
    return (
      <p className="text-xs text-muted-foreground">
        {ineligibleMessage(returnable.reason, returnable.window_days)}
      </p>
    );
  }

  const chosen = Object.entries(selected).filter(([, quantity]) => quantity > 0);
  const preview = chosen.reduce((total, [id, quantity]) => {
    const line = lines.find((item) => item.order_item_id === id);
    return total + (line ? Number(line.unit_price) * quantity : 0);
  }, 0);

  function toggle(item: (typeof lines)[number], checked: boolean) {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[item.order_item_id] = item.returnable;
      else delete next[item.order_item_id];
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason) return;

    setPending(true);
    const result = await requestReturn({
      orderShopId,
      reason,
      details: details.trim() || undefined,
      items: chosen.map(([order_item_id, quantity]) => ({ order_item_id, quantity })),
    });
    setPending(false);

    if (result.ok) {
      toast.success(`Return ${result.data.return_number} requested`, {
        description: `${shopName} will review it. Expected refund ${formatMoney(result.data.refund_amount, currency)}.`,
      });
      setOpen(false);
      setSelected({});
      setReason('');
      setDetails('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Undo2 className="size-4" />
        Return items
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>Return items to {shopName}</DialogTitle>
              <DialogDescription>
                Choose what you are sending back and why. The refund is calculated from what you
                actually paid for those items.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <fieldset>
                <legend className="text-sm font-medium">Which items?</legend>
                <ul className="mt-2 space-y-2">
                  {lines.map((item) => {
                    const checked = (selected[item.order_item_id] ?? 0) > 0;
                    return (
                      <li key={item.order_item_id}>
                        <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 hover:bg-muted/40">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(value) => toggle(item, value === true)}
                          />
                          <span className="relative size-11 shrink-0 overflow-hidden rounded-md border bg-muted">
                            {item.image_url && (
                              <Image src={item.image_url} alt="" fill sizes="44px" className="object-cover" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-1 block text-sm font-medium">{item.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {item.variant ? `${item.variant} · ` : ''}
                              {formatMoney(item.unit_price, currency)} × {item.returnable}
                              {item.already_returned > 0 && ` · ${item.already_returned} already returned`}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>

              <div>
                <Label htmlFor="return-reason">Reason</Label>
                <Select value={reason} onValueChange={(value) => setReason(value as ReturnReason)}>
                  <SelectTrigger id="return-reason" className="mt-1.5">
                    <SelectValue placeholder="Why are you returning these?" />
                  </SelectTrigger>
                  <SelectContent>
                    {RETURN_REASONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="return-details">Anything the shop should know? (optional)</Label>
                <textarea
                  id="return-details"
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="The left earcup rattles when the volume is above half."
                  className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              {chosen.length > 0 && (
                <p className="rounded-lg bg-muted/60 p-3 text-sm">
                  Expected refund{' '}
                  <strong className="font-semibold">{formatMoney(preview, currency)}</strong>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Confirmed by the shop from your original receipt. Delivery charges are not
                    refunded.
                  </span>
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !chosen.length || !reason}>
                {pending && <Loader2 className="size-4 animate-spin" />}
                Request return
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
