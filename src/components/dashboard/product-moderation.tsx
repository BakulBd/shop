'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ExternalLink, MoreVertical, ShieldX, X } from 'lucide-react';
import { toast } from 'sonner';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { moderateProduct } from '@/lib/actions/admin';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DataTable, type Column } from '@/components/ui/data-table';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Product, ProductStatus } from '@/types/database';

type Row = Product & {
  shop: { id: string; name: string; slug: string } | null;
  category: { id: string; name: string } | null;
};

export function ProductModerationTable({
  products,
  currency,
  canModerate,
  empty,
}: {
  products: Row[];
  currency: CurrencyConfig;
  canModerate: boolean;
  empty: React.ReactNode;
}) {
  const router = useRouter();
  const [target, setTarget] = React.useState<{ product: Row; status: ProductStatus } | null>(null);
  const [reason, setReason] = React.useState('');
  const [pending, setPending] = React.useState(false);

  async function apply() {
    if (!target || pending) return;
    setPending(true);
    const result = await moderateProduct(target.product.id, target.status, reason.trim() || undefined);
    if (result.ok) {
      toast.success(result.message ?? 'Updated');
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
      key: 'product',
      header: 'Product',
      primary: true,
      cell: (product) => (
        <div className="min-w-0">
          <Link href={`/products/${product.slug}`} className="line-clamp-1 font-medium hover:text-primary">
            {product.name}
          </Link>
          <p className="truncate text-xs text-muted-foreground">
            {product.shop?.name ?? 'Unknown shop'}
            {product.category ? ` · ${product.category.name}` : ''}
          </p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      cell: (p) => <span className="tabular-nums">{formatMoney(p.price, currency)}</span>,
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      mobileHidden: true,
      cell: (p) => (
        <span className="tabular-nums">{p.track_inventory ? p.stock_quantity : '—'}</span>
      ),
    },
    {
      key: 'sold',
      header: 'Sold',
      align: 'right',
      mobileHidden: true,
      cell: (p) => <span className="tabular-nums">{p.sold_count}</span>,
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        rows={products}
        rowKey={(p) => p.id}
        caption="Products"
        empty={empty}
        actions={(product) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${product.name}`}>
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/products/${product.slug}`} target="_blank">
                  <ExternalLink /> View product
                </Link>
              </DropdownMenuItem>
              {product.shop && (
                <DropdownMenuItem asChild>
                  <Link href={`/shops/${product.shop.slug}`} target="_blank">
                    <ExternalLink /> View shop
                  </Link>
                </DropdownMenuItem>
              )}

              {canModerate && (
                <>
                  <DropdownMenuSeparator />
                  {product.status !== 'active' && (
                    <DropdownMenuItem onSelect={() => setTarget({ product, status: 'active' })}>
                      <Check /> Approve &amp; publish
                    </DropdownMenuItem>
                  )}
                  {product.status !== 'rejected' && (
                    <DropdownMenuItem destructive onSelect={() => setTarget({ product, status: 'rejected' })}>
                      <X /> Reject
                    </DropdownMenuItem>
                  )}
                  {product.status !== 'archived' && (
                    <DropdownMenuItem onSelect={() => setTarget({ product, status: 'archived' })}>
                      <ShieldX /> Archive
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
                ? 'Publish this product?'
                : target?.status === 'rejected'
                  ? 'Reject this product?'
                  : 'Archive this product?'}
            </DialogTitle>
            <DialogDescription>
              {target?.status === 'active'
                ? 'It becomes visible on the storefront immediately and the vendor is notified.'
                : target?.status === 'rejected'
                  ? 'The vendor is notified with your reason and can edit and resubmit.'
                  : 'It is hidden from the storefront. Order history is unaffected.'}
            </DialogDescription>
          </DialogHeader>

          {target?.status === 'rejected' && (
            <div>
              <Label htmlFor="reject-reason" required>
                Reason (shown to the vendor)
              </Label>
              <Textarea
                id="reject-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={300}
                className="mt-1.5"
                disabled={pending}
                placeholder="Images do not match the description…"
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant={target?.status === 'rejected' ? 'destructive' : 'default'}
              onClick={apply}
              loading={pending}
              loadingText="Applying…"
              disabled={target?.status === 'rejected' && reason.trim().length < 3}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
