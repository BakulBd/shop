'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { settlePayout, type PayoutStatus } from '@/lib/actions/payouts';
import type { PayoutRow } from '@/lib/queries/payouts';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

/** Forward only, and each step names what it commits the platform to. */
const NEXT: Partial<Record<PayoutStatus, { status: PayoutStatus; label: string }[]>> = {
  requested: [
    { status: 'approved', label: 'Approve' },
    { status: 'rejected', label: 'Decline' },
  ],
  approved: [
    { status: 'paid', label: 'Mark as paid' },
    { status: 'failed', label: 'Transfer failed' },
  ],
};

export function SettlePayoutActions({
  payout,
  currency,
}: {
  payout: PayoutRow;
  currency: CurrencyConfig;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState<PayoutStatus | null>(null);
  const [reference, setReference] = React.useState('');
  const [note, setNote] = React.useState('');
  const [pending, setPending] = React.useState(false);

  const steps = NEXT[payout.status] ?? [];
  if (!steps.length) return null;

  async function commit(status: PayoutStatus) {
    setPending(true);
    const result = await settlePayout({
      payoutId: payout.id,
      status: status as Exclude<PayoutStatus, 'requested'>,
      reference: reference.trim() || undefined,
      note: note.trim() || undefined,
    });
    setPending(false);
    setOpen(null);

    if (result.ok) {
      toast.success(status === 'paid' ? 'Recorded as paid' : 'Payout updated');
      setReference('');
      setNote('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {steps.map((step) => (
          <Button
            key={step.status}
            size="sm"
            variant={
              step.status === 'rejected' || step.status === 'failed' ? 'outline' : 'default'
            }
            onClick={() => setOpen(step.status)}
            className={
              step.status === 'rejected' || step.status === 'failed' ? 'text-destructive' : undefined
            }
          >
            {step.label}
          </Button>
        ))}
      </div>

      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {open === 'paid'
                ? `Record ${formatMoney(payout.amount, currency)} as sent?`
                : open === 'approved'
                  ? 'Approve this payout?'
                  : open === 'rejected'
                    ? 'Decline this payout?'
                    : 'Mark the transfer as failed?'}
            </DialogTitle>
            <DialogDescription>
              {open === 'paid' ? (
                <>
                  This tells {payout.shop?.name ?? 'the vendor'} the money has been sent. It cannot
                  be undone here — a mistake needs a correcting adjustment.
                </>
              ) : open === 'rejected' || open === 'failed' ? (
                <>
                  The {formatMoney(payout.amount, currency)} returns to the vendor&rsquo;s available
                  balance and can be requested again.
                </>
              ) : (
                <>The amount stays claimed while you arrange the transfer.</>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {open === 'paid' && (
              <div>
                <Label htmlFor="payout-reference">Transaction reference</Label>
                <Input
                  id="payout-reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="Bank or wallet transaction id"
                  maxLength={120}
                  className="mt-1.5"
                />
              </div>
            )}
            <div>
              <Label htmlFor="payout-note">
                {open === 'rejected' ? 'Why (the vendor sees this)' : 'Note (optional)'}
              </Label>
              <textarea
                id="payout-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                maxLength={500}
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => open && void commit(open)}
              disabled={pending || (open === 'rejected' && !note.trim())}
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
