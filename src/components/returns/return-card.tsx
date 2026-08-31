'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, PackageCheck, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { cancelReturn, resolveReturn, type ReturnStatus } from '@/lib/actions/returns';
import type { ReturnRecord } from '@/lib/queries/returns';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { REASON_LABEL, STATUS_COPY } from '@/components/returns/return-labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

/** Which transitions a shop may make from here, in the order they happen. */
const NEXT_STEPS: Partial<Record<ReturnStatus, { status: ReturnStatus; label: string }[]>> = {
  requested: [
    { status: 'approved', label: 'Approve return' },
    { status: 'rejected', label: 'Decline' },
  ],
  approved: [
    { status: 'received', label: 'Mark received' },
    { status: 'rejected', label: 'Decline' },
  ],
  in_transit: [{ status: 'received', label: 'Mark received' }],
  received: [
    { status: 'refunded', label: 'Issue refund' },
    { status: 'rejected', label: 'Decline' },
  ],
};

const TONE: Record<ReturnStatus, 'success' | 'destructive' | 'muted' | 'default'> = {
  requested: 'default',
  approved: 'default',
  in_transit: 'default',
  received: 'default',
  refunded: 'success',
  rejected: 'destructive',
  cancelled: 'muted',
};

export function ReturnCard({
  record,
  currency,
  role,
}: {
  record: ReturnRecord;
  currency: CurrencyConfig;
  /** Customers can withdraw; shops and admins can move it forward. */
  role: 'customer' | 'staff';
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<ReturnStatus | 'cancel' | null>(null);
  const [confirm, setConfirm] = React.useState<ReturnStatus | null>(null);
  const [note, setNote] = React.useState('');

  const copy = STATUS_COPY[record.status];
  const steps = role === 'staff' ? (NEXT_STEPS[record.status] ?? []) : [];
  const canWithdraw = role === 'customer' && ['requested', 'approved'].includes(record.status);

  async function advance(status: ReturnStatus) {
    setPending(status);
    const result = await resolveReturn({
      returnId: record.id,
      status: status as Exclude<ReturnStatus, 'requested' | 'cancelled'>,
      note: note.trim() || undefined,
    });
    setPending(null);
    setConfirm(null);

    if (result.ok) {
      toast.success(
        status === 'refunded'
          ? `Refunded ${formatMoney(record.refund_amount, currency)}`
          : 'Return updated',
      );
      setNote('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  async function withdraw() {
    setPending('cancel');
    const result = await cancelReturn(record.id);
    setPending(null);
    if (result.ok) {
      toast.success('Return withdrawn');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Undo2 className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="font-mono">{record.return_number}</span>
            {record.order && (
              <Link
                href={
                  role === 'customer'
                    ? `/account/orders/${record.order_id}`
                    : `/vendor/orders/${record.order_id}`
                }
                className="text-sm font-normal text-muted-foreground hover:text-primary"
              >
                {record.order.order_number}
              </Link>
            )}
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {REASON_LABEL[record.reason]}
            {record.shop && role !== 'customer' ? '' : record.shop ? ` · ${record.shop.name}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <Badge variant={TONE[record.status]}>{copy.label}</Badge>
          <p className="mt-1.5 font-display text-sm font-bold tabular-nums">
            {formatMoney(record.refund_amount, currency)}
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{copy.detail}</p>

        <ul className="divide-y rounded-lg border">
          {record.items.map((line) => (
            <li key={line.id} className="flex items-center gap-3 p-3">
              <span className="relative size-10 shrink-0 overflow-hidden rounded border bg-muted">
                {line.order_item?.image_url_snapshot && (
                  <Image
                    src={line.order_item.image_url_snapshot}
                    alt=""
                    fill
                    sizes="40px"
                    className="object-cover"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 block text-sm font-medium">
                  {line.order_item?.product_name_snapshot ?? 'Item'}
                </span>
                <span className="text-xs text-muted-foreground">
                  {line.order_item?.variant_name_snapshot
                    ? `${line.order_item.variant_name_snapshot} · `
                    : ''}
                  {formatMoney(line.unit_price, currency)} × {line.quantity}
                </span>
              </span>
              <span className="shrink-0 text-sm tabular-nums">
                {formatMoney(line.line_refund, currency)}
              </span>
            </li>
          ))}
        </ul>

        {record.details && (
          <p className="rounded-lg bg-muted/50 p-3 text-sm">
            <span className="font-medium">What the customer said: </span>
            {record.details}
          </p>
        )}

        {record.resolution_note && (
          <p className="rounded-lg border-l-2 border-primary bg-primary-soft/40 p-3 text-sm">
            <span className="font-medium">From the shop: </span>
            {record.resolution_note}
          </p>
        )}

        {steps.length > 0 && (
          <div className="space-y-3 border-t pt-4">
            <label className="block text-sm font-medium" htmlFor={`note-${record.id}`}>
              Message to the customer (optional)
            </label>
            <textarea
              id={`note-${record.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="Send it to the address on your dispatch note and we will refund on arrival."
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex flex-wrap gap-2">
              {steps.map((step) => (
                <Button
                  key={step.status}
                  size="sm"
                  variant={step.status === 'rejected' ? 'outline' : 'default'}
                  disabled={pending !== null}
                  onClick={() =>
                    // Refunds move money and stock, so they are confirmed.
                    step.status === 'refunded' ? setConfirm(step.status) : void advance(step.status)
                  }
                  className={step.status === 'rejected' ? 'text-destructive' : undefined}
                >
                  {pending === step.status && <Loader2 className="size-4 animate-spin" />}
                  {step.status === 'refunded' && <PackageCheck className="size-4" />}
                  {step.label}
                </Button>
              ))}
            </div>
          </div>
        )}

        {canWithdraw && (
          <div className="border-t pt-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void withdraw()}
              disabled={pending !== null}
              className="text-muted-foreground"
            >
              {pending === 'cancel' && <Loader2 className="size-4 animate-spin" />}
              Withdraw this return
            </Button>
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirm === 'refunded'}
        onOpenChange={(next) => setConfirm(next ? 'refunded' : null)}
        title={`Refund ${formatMoney(record.refund_amount, currency)}?`}
        description={
          <>
            This returns the items to your stock, corrects your sales figures, and marks the
            order as refunded for the customer.
            <br />
            <br />
            It cannot be undone from here.
          </>
        }
        confirmLabel="Issue refund"
        onConfirm={() => advance('refunded')}
      />
    </Card>
  );
}
