'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, CheckCircle2, ExternalLink, MoreVertical, Store, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { setShopStatus } from '@/lib/actions/admin';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Rating } from '@/components/ui/rating';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Shop, ShopStatus } from '@/types/database';

type Row = Shop & { owner: { id: string; full_name: string | null; avatar_url: string | null } | null };

export function ShopAdminTable({
  shops,
  currency,
  canApprove,
  empty,
}: {
  shops: Row[];
  currency: CurrencyConfig;
  canApprove: boolean;
  empty?: React.ReactNode;
}) {
  const router = useRouter();
  const [target, setTarget] = React.useState<{ shop: Row; status: ShopStatus } | null>(null);
  const [reason, setReason] = React.useState('');
  const [pending, setPending] = React.useState(false);

  async function apply() {
    if (!target || pending) return;
    setPending(true);
    const result = await setShopStatus(target.shop.id, target.status, reason.trim() || undefined);
    if (result.ok) {
      toast.success(result.message ?? 'Shop updated');
      setTarget(null);
      setReason('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  const columns: Column<Row>[] = [
    {
      key: 'shop',
      header: 'Shop',
      primary: true,
      cell: (shop) => (
        <div className="flex items-center gap-3">
          <div className="relative size-9 shrink-0 overflow-hidden rounded-lg border bg-muted">
            {shop.logo_url ? (
              <Image src={shop.logo_url} alt="" fill sizes="36px" className="object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center">
                <Store className="size-4 text-muted-foreground" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <Link href={`/shops/${shop.slug}`} className="block truncate font-medium hover:text-primary">
              {shop.name}
            </Link>
            <p className="truncate text-xs text-muted-foreground">
              {shop.owner?.full_name ?? 'Unknown owner'}
            </p>
          </div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', cell: (shop) => <StatusBadge status={shop.status} /> },
    {
      key: 'products',
      header: 'Products',
      align: 'right',
      cell: (shop) => <span className="tabular-nums">{shop.product_count}</span>,
    },
    {
      key: 'sales',
      header: 'Lifetime sales',
      align: 'right',
      cell: (shop) => (
        <span className="font-medium tabular-nums">{formatMoney(shop.total_sales, currency)}</span>
      ),
    },
    {
      key: 'rating',
      header: 'Rating',
      mobileHidden: true,
      cell: (shop) => <Rating value={Number(shop.rating_average)} count={shop.rating_count} />,
    },
    {
      key: 'joined',
      header: 'Joined',
      align: 'right',
      mobileHidden: true,
      cell: (shop) => <span className="text-muted-foreground">{formatDate(shop.created_at)}</span>,
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        rows={shops}
        rowKey={(s) => s.id}
        caption="Shops"
        empty={
          empty ?? (
            <EmptyState
              icon={Store}
              title="No shops yet"
              description="Shops are created automatically when you approve a vendor application."
              action={{ label: 'Review applications', href: '/admin/applications' }}
            />
          )
        }
        actions={(shop) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${shop.name}`}>
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/shops/${shop.slug}`} target="_blank">
                  <ExternalLink /> View shop
                </Link>
              </DropdownMenuItem>
              {shop.owner && (
                <DropdownMenuItem asChild>
                  <Link href={`/admin/users/${shop.owner.id}`}>
                    <Store /> View owner
                  </Link>
                </DropdownMenuItem>
              )}
              {canApprove && (
                <>
                  <DropdownMenuSeparator />
                  {shop.status !== 'active' && (
                    <DropdownMenuItem onSelect={() => setTarget({ shop, status: 'active' })}>
                      <CheckCircle2 /> Activate
                    </DropdownMenuItem>
                  )}
                  {shop.status !== 'suspended' && (
                    <DropdownMenuItem destructive onSelect={() => setTarget({ shop, status: 'suspended' })}>
                      <Ban /> Suspend
                    </DropdownMenuItem>
                  )}
                  {shop.status !== 'closed' && (
                    <DropdownMenuItem onSelect={() => setTarget({ shop, status: 'closed' })}>
                      <XCircle /> Close
                    </DropdownMenuItem>
                  )}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />

      <Dialog open={Boolean(target)} onOpenChange={(v) => !pending && !v && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {target?.status === 'active'
                ? `Activate ${target.shop.name}?`
                : target?.status === 'suspended'
                  ? `Suspend ${target.shop.name}?`
                  : `Close ${target?.shop.name}?`}
            </DialogTitle>
            <DialogDescription>
              {target?.status === 'active'
                ? 'The shop and every active product become visible and purchasable again.'
                : 'The shop leaves the storefront immediately and its products can no longer be bought. Existing orders are unaffected and must still be fulfilled.'}
            </DialogDescription>
          </DialogHeader>

          {target?.status === 'suspended' && (
            <div>
              <Label htmlFor="shop-reason">Reason (shown to the vendor)</Label>
              <Textarea
                id="shop-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={300}
                className="mt-1.5"
                disabled={pending}
                placeholder="Repeated late fulfilment…"
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant={target?.status === 'active' ? 'default' : 'destructive'}
              onClick={apply}
              loading={pending}
              loadingText="Applying…"
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
