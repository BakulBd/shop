import { cn } from '@/lib/utils';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  AccountStatus, ApplicationStatus, OrderStatus, PaymentStatus,
  ProductStatus, ReportStatus, ReviewStatus, ShopStatus,
} from '@/types/database';

type AnyStatus =
  | OrderStatus | PaymentStatus | ProductStatus | ShopStatus
  | ApplicationStatus | AccountStatus | ReviewStatus | ReportStatus | 'active' | 'inactive';

/** One vocabulary for status colour and wording across every dashboard. */
const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  // Orders
  pending: { label: 'Pending', variant: 'warning' },
  confirmed: { label: 'Confirmed', variant: 'primarySoft' },
  processing: { label: 'Processing', variant: 'primarySoft' },
  packed: { label: 'Packed', variant: 'primarySoft' },
  shipped: { label: 'Shipped', variant: 'primarySoft' },
  delivered: { label: 'Delivered', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'destructive' },
  returned: { label: 'Returned', variant: 'warning' },
  refunded: { label: 'Refunded', variant: 'muted' },
  // Payments
  paid: { label: 'Paid', variant: 'success' },
  failed: { label: 'Failed', variant: 'destructive' },
  partially_refunded: { label: 'Part. refunded', variant: 'warning' },
  // Products & content
  draft: { label: 'Draft', variant: 'muted' },
  pending_review: { label: 'In review', variant: 'warning' },
  rejected: { label: 'Rejected', variant: 'destructive' },
  archived: { label: 'Archived', variant: 'muted' },
  active: { label: 'Active', variant: 'success' },
  inactive: { label: 'Inactive', variant: 'muted' },
  // Shops & accounts
  suspended: { label: 'Suspended', variant: 'destructive' },
  banned: { label: 'Banned', variant: 'destructive' },
  deactivated: { label: 'Deactivated', variant: 'muted' },
  closed: { label: 'Closed', variant: 'muted' },
  approved: { label: 'Approved', variant: 'success' },
  more_info_requested: { label: 'Info requested', variant: 'warning' },
  // Reviews & reports
  open: { label: 'Open', variant: 'warning' },
  reviewing: { label: 'Reviewing', variant: 'primarySoft' },
  resolved: { label: 'Resolved', variant: 'success' },
  dismissed: { label: 'Dismissed', variant: 'muted' },
};

export function StatusBadge({
  status,
  className,
}: {
  status: AnyStatus | string;
  className?: string;
}) {
  const config = STATUS[status] ?? { label: status.replace(/_/g, ' '), variant: 'muted' as const };
  return (
    <Badge variant={config.variant} className={cn('capitalize', className)}>
      {config.label}
    </Badge>
  );
}

export function statusLabel(status: string): string {
  return STATUS[status]?.label ?? status.replace(/_/g, ' ');
}
