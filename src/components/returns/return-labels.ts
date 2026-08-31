import type { ReturnReason, ReturnStatus } from '@/lib/actions/returns';

/**
 * Human wording for return states, in one place so the customer, the vendor and
 * the admin are never shown three different names for the same thing.
 */
export const RETURN_REASONS: { value: ReturnReason; label: string; hint: string }[] = [
  { value: 'damaged', label: 'Arrived damaged', hint: 'Broken, cracked or crushed in transit' },
  { value: 'wrong_item', label: 'Wrong item sent', hint: 'Not what was ordered' },
  { value: 'not_as_described', label: 'Not as described', hint: 'Differs from the listing' },
  { value: 'missing_parts', label: 'Missing parts', hint: 'Something was not in the box' },
  { value: 'quality', label: 'Quality not acceptable', hint: 'Faulty or below standard' },
  { value: 'arrived_late', label: 'Arrived too late', hint: 'No longer needed by the time it came' },
  { value: 'no_longer_needed', label: 'Changed my mind', hint: 'Unused and unopened' },
  { value: 'other', label: 'Something else', hint: 'Tell the shop what happened' },
];

export const REASON_LABEL: Record<ReturnReason, string> = Object.fromEntries(
  RETURN_REASONS.map((reason) => [reason.value, reason.label]),
) as Record<ReturnReason, string>;

export const STATUS_COPY: Record<ReturnStatus, { label: string; detail: string }> = {
  requested: { label: 'Awaiting the shop', detail: 'The shop has been notified and will respond.' },
  approved: { label: 'Approved', detail: 'Send the items back — your refund follows on arrival.' },
  rejected: { label: 'Declined', detail: 'The shop could not accept this return.' },
  in_transit: { label: 'On its way back', detail: 'We are waiting for the shop to receive it.' },
  received: { label: 'Received by the shop', detail: 'Your refund is being processed.' },
  refunded: { label: 'Refunded', detail: 'The money has been returned to you.' },
  cancelled: { label: 'Cancelled', detail: 'You withdrew this return request.' },
};

/** Why a return is not possible, said plainly rather than as a code. */
export function ineligibleMessage(reason: string | null, windowDays: number): string {
  switch (reason) {
    case 'returns_disabled':
      return 'This marketplace is not accepting returns at the moment.';
    case 'not_delivered':
      return 'You can request a return once these items have been delivered.';
    case 'window_closed':
      return `The ${windowDays}-day return window for this delivery has closed.`;
    case 'already_open':
      return 'There is already an open return for this order.';
    default:
      return 'These items cannot be returned.';
  }
}
