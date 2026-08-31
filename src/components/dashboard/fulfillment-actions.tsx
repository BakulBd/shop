'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Truck } from 'lucide-react';
import { toast } from 'sonner';

import { updateFulfillment } from '@/lib/actions/vendor';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { statusLabel } from '@/components/ui/status-badge';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import type { OrderStatus } from '@/types/database';

/**
 * The state machine, mirrored from `is_valid_order_transition()` in the
 * database. The UI only offers legal moves; the database refuses the rest
 * regardless of what the client sends.
 */
const NEXT_STATUSES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'packed', 'cancelled'],
  processing: ['packed', 'shipped', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned', 'refunded'],
  returned: ['refunded'],
};

export function FulfillmentActions({
  orderShopId,
  status,
  trackingNumber,
  courier,
  compact = false,
}: {
  orderShopId: string;
  status: OrderStatus;
  trackingNumber?: string | null;
  courier?: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [target, setTarget] = React.useState<OrderStatus | null>(null);
  const [pending, setPending] = React.useState(false);
  const [tracking, setTracking] = React.useState(trackingNumber ?? '');
  const [courierName, setCourierName] = React.useState(courier ?? '');
  const [note, setNote] = React.useState('');

  const options = NEXT_STATUSES[status] ?? [];
  if (!options.length) {
    return compact ? null : (
      <p className="text-sm text-muted-foreground">
        This order is complete — no further status changes are possible.
      </p>
    );
  }

  async function confirm() {
    if (!target || pending) return;
    setPending(true);

    const result = await updateFulfillment({
      order_shop_id: orderShopId,
      status: target,
      note: note.trim() || null,
      tracking_number: tracking.trim() || null,
      courier: courierName.trim() || null,
    });

    if (result.ok) {
      toast.success(result.message ?? 'Order updated');
      setTarget(null);
      setNote('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  const destructive = target === 'cancelled' || target === 'returned' || target === 'refunded';
  const needsTracking = target === 'shipped';

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={option}
            size={compact ? 'sm' : 'default'}
            variant={option === 'cancelled' || option === 'returned' ? 'outline' : 'default'}
            onClick={() => setTarget(option)}
            className={option === 'cancelled' ? 'text-destructive hover:bg-destructive/10' : undefined}
          >
            {option === 'shipped' ? <Truck className="size-4" /> : <ArrowRight className="size-4" />}
            Mark {statusLabel(option).toLowerCase()}
          </Button>
        ))}
      </div>

      <Dialog open={Boolean(target)} onOpenChange={(v) => !pending && !v && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark as {target ? statusLabel(target).toLowerCase() : ''}?</DialogTitle>
            <DialogDescription>
              {target === 'cancelled'
                ? 'Stock for every item in this shop’s part of the order goes straight back on sale, and the customer is notified immediately.'
                : target === 'returned'
                  ? 'Stock is returned to your inventory and the customer is told the return was accepted.'
                  : target === 'delivered'
                    ? 'For cash on delivery, the order settles as paid once every shop in it has delivered.'
                    : 'The customer sees this update on their order timeline right away.'}
            </DialogDescription>
          </DialogHeader>

          {needsTracking && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="courier">Courier</Label>
                <Input
                  id="courier"
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="Pathao, Sundarban…"
                  className="mt-1.5"
                  disabled={pending}
                />
              </div>
              <div>
                <Label htmlFor="tracking">Tracking number</Label>
                <Input
                  id="tracking"
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                  className="mt-1.5 font-mono"
                  disabled={pending}
                />
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="fulfil-note">Note to the customer (optional)</Label>
            <Textarea
              id="fulfil-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={300}
              className="mt-1.5"
              disabled={pending}
              placeholder={target === 'cancelled' ? 'Out of stock, sorry…' : 'Packed and on its way…'}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant={destructive ? 'destructive' : 'default'}
              onClick={confirm}
              loading={pending}
              loadingText="Updating…"
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
