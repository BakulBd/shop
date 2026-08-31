'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { cancelOrder } from '@/lib/actions/checkout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';

export function CancelOrderButton({ orderId, orderNumber }: { orderId: string; orderNumber: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [pending, setPending] = React.useState(false);

  async function confirm() {
    if (pending) return;
    setPending(true);

    const result = await cancelOrder(orderId, reason.trim());
    if (result.ok) {
      toast.success(result.message ?? 'Order cancelled');
      setOpen(false);
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive hover:bg-destructive/10">
          <XCircle className="size-4" />
          Cancel order
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel {orderNumber}?</DialogTitle>
          <DialogDescription>
            Every shop in this order will be told to stop preparing it, and the stock goes straight
            back on sale. This cannot be undone — you would need to place a new order.
          </DialogDescription>
        </DialogHeader>

        <div>
          <Label htmlFor="cancel-reason" required>
            Why are you cancelling?
          </Label>
          <Textarea
            id="cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={300}
            placeholder="Ordered by mistake, found it cheaper, changed my mind…"
            className="mt-1.5"
            disabled={pending}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Keep my order
          </Button>
          <Button
            variant="destructive"
            onClick={confirm}
            loading={pending}
            loadingText="Cancelling…"
            disabled={reason.trim().length < 3}
          >
            Cancel order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
