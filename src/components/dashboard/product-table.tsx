'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive, Copy, ExternalLink, ImageOff, MoreVertical, Pencil, Trash2, Undo2,
} from 'lucide-react';
import { toast } from 'sonner';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { deleteProduct, setProductStatus } from '@/lib/actions/vendor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { StatusBadge } from '@/components/ui/status-badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Product } from '@/types/database';

type Row = Product & { primary_image?: string | null };

export function VendorProductTable({
  products,
  currency,
  empty,
}: {
  products: Row[];
  currency: CurrencyConfig;
  empty: React.ReactNode;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = React.useState<Row | null>(null);

  async function changeStatus(product: Row, status: 'draft' | 'active' | 'archived') {
    const result = await setProductStatus(product.id, status);
    if (result.ok) {
      toast.success(result.message ?? 'Updated');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    const result = await deleteProduct(deleting.id);
    if (result.ok) {
      toast.success(result.message ?? 'Deleted');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Product',
      primary: true,
      cell: (product) => (
        <div className="flex items-center gap-3">
          <div className="relative size-10 shrink-0 overflow-hidden rounded-md border bg-muted">
            {product.primary_image ? (
              <Image src={product.primary_image} alt="" fill sizes="40px" className="object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center">
                <ImageOff className="size-4 text-muted-foreground/40" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <Link
              href={`/vendor/products/${product.id}/edit`}
              className="line-clamp-1 font-medium hover:text-primary"
            >
              {product.name}
            </Link>
            <p className="text-xs text-muted-foreground">
              {product.sku ? <span className="font-mono">{product.sku}</span> : 'No SKU'}
              {product.has_variants && ' · has variants'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (product) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge status={product.status} />
          {product.featured && <Badge variant="accent">Featured</Badge>}
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      cell: (product) => (
        <div className="tabular-nums">
          <p className="font-medium">{formatMoney(product.price, currency)}</p>
          {product.compare_at_price ? (
            <p className="text-xs text-muted-foreground line-through">
              {formatMoney(product.compare_at_price, currency)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      cell: (product) =>
        !product.track_inventory ? (
          <span className="text-xs text-muted-foreground">Not tracked</span>
        ) : (
          <Badge
            variant={
              product.stock_quantity === 0
                ? 'destructive'
                : product.stock_quantity <= product.low_stock_threshold
                  ? 'warning'
                  : 'muted'
            }
          >
            {product.stock_quantity}
          </Badge>
        ),
    },
    {
      key: 'sold',
      header: 'Sold',
      align: 'right',
      mobileHidden: true,
      cell: (product) => <span className="tabular-nums">{product.sold_count}</span>,
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        rows={products}
        rowKey={(p) => p.id}
        empty={empty}
        caption="Your products"
        actions={(product) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${product.name}`}>
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/vendor/products/${product.id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </DropdownMenuItem>
              {product.status === 'active' && (
                <DropdownMenuItem asChild>
                  <Link href={`/products/${product.slug}`} target="_blank">
                    <ExternalLink /> View live
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard.writeText(
                    `${window.location.origin}/products/${product.slug}`,
                  );
                  toast.success('Link copied');
                }}
              >
                <Copy /> Copy link
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              {product.status !== 'active' && (
                <DropdownMenuItem onSelect={() => changeStatus(product, 'active')}>
                  <Undo2 /> Publish
                </DropdownMenuItem>
              )}
              {product.status === 'active' && (
                <DropdownMenuItem onSelect={() => changeStatus(product, 'draft')}>
                  <Undo2 /> Move to draft
                </DropdownMenuItem>
              )}
              {product.status !== 'archived' && (
                <DropdownMenuItem onSelect={() => changeStatus(product, 'archived')}>
                  <Archive /> Archive
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              <DropdownMenuItem destructive onSelect={() => setDeleting(product)}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description={
          <>
            This removes the product, its images and its variants. If it appears on any past order it
            is <strong>archived instead of deleted</strong>, so order history stays intact.
          </>
        }
        confirmLabel="Delete product"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}
