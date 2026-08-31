'use client';

import Link from 'next/link';
import { Boxes, Pencil } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { InventoryAdjuster } from '@/components/dashboard/inventory-adjuster';
import type { Product } from '@/types/database';

export function InventoryTable({
  products,
  emptyTitle,
  emptyDescription,
}: {
  products: Product[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  const columns: Column<Product>[] = [
    {
      key: 'name',
      header: 'Product',
      primary: true,
      cell: (product) => (
        <div className="min-w-0">
          <Link
            href={`/vendor/products/${product.id}/edit`}
            className="line-clamp-1 font-medium hover:text-primary"
          >
            {product.name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {product.sku ? <span className="font-mono">{product.sku}</span> : 'No SKU'}
            {product.has_variants && ' · variant stock'}
          </p>
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'In stock',
      align: 'right',
      cell: (product) => (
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
      key: 'threshold',
      header: 'Alert at',
      align: 'right',
      mobileHidden: true,
      cell: (product) => <span className="tabular-nums">{product.low_stock_threshold}</span>,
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
    <DataTable
      columns={columns}
      rows={products}
      rowKey={(p) => p.id}
      caption="Inventory"
      empty={<EmptyState compact icon={Boxes} title={emptyTitle} description={emptyDescription} />}
      actions={(product) =>
        product.has_variants ? (
          <Button asChild variant="ghost" size="icon-sm" aria-label="Edit variants">
            <Link href={`/vendor/products/${product.id}/edit`}>
              <Pencil className="size-4" />
            </Link>
          </Button>
        ) : (
          <InventoryAdjuster
            productId={product.id}
            productName={product.name}
            currentStock={product.stock_quantity}
          />
        )
      }
    />
  );
}
