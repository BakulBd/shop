import { Badge } from '@/components/ui/badge';
import type { PayoutStatus } from '@/lib/actions/payouts';

/** One vocabulary for payout states, shared by the vendor and admin views. */
export const PAYOUT_COPY: Record<PayoutStatus, { label: string; detail: string }> = {
  requested: { label: 'Requested', detail: 'Waiting for an administrator to review it.' },
  approved: { label: 'Approved', detail: 'Agreed — the transfer has not been sent yet.' },
  paid: { label: 'Paid', detail: 'The money has been sent.' },
  rejected: { label: 'Declined', detail: 'The amount has been returned to your available balance.' },
  failed: { label: 'Transfer failed', detail: 'The amount is available to request again.' },
};

const TONE: Record<PayoutStatus, 'success' | 'destructive' | 'muted' | 'default'> = {
  requested: 'default',
  approved: 'default',
  paid: 'success',
  rejected: 'destructive',
  failed: 'destructive',
};

export function PayoutStatusBadge({ status }: { status: PayoutStatus }) {
  return <Badge variant={TONE[status]}>{PAYOUT_COPY[status].label}</Badge>;
}
