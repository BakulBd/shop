import type { Metadata } from 'next';
import { AlertTriangle, History } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { getInventoryMovements, listVendorProducts } from '@/lib/queries/vendor';
import { formatDateTime } from '@/lib/utils';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { InventoryTable } from '@/components/dashboard/inventory-table';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export const metadata: Metadata = { title: 'Inventory' };

export default async function InventoryPage() {
  const session = await requireVendor('/vendor/inventory');
  const shopId = session.shop!.id;

  const [{ products }, movements] = await Promise.all([
    listVendorProducts({ shopId, limit: 60 }),
    getInventoryMovements(shopId, 50),
  ]);

  const tracked = products.filter((p) => p.track_inventory);
  const lowStock = tracked.filter(
    (p) => p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold,
  );
  const outOfStock = tracked.filter((p) => p.stock_quantity === 0);

  return (
    <VendorShell
      shopName={session.shop!.name}
      shopStatus={session.shop!.status}
      lowStock={lowStock.length + outOfStock.length}
    >
      <PageHeader
        title="Inventory"
        description="Stock levels across your catalogue, with an audit trail of every change."
      />

      {(lowStock.length > 0 || outOfStock.length > 0) && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <p>
            <strong>{outOfStock.length}</strong> product{outOfStock.length === 1 ? ' is' : 's are'} out
            of stock and <strong>{lowStock.length}</strong> {lowStock.length === 1 ? 'is' : 'are'}{' '}
            running low. Out-of-stock products stay listed but cannot be bought.
          </p>
        </div>
      )}

      <Tabs defaultValue="all">
        <TabsList>
          <TabsTrigger value="all">All ({tracked.length})</TabsTrigger>
          <TabsTrigger value="low">Low stock ({lowStock.length})</TabsTrigger>
          <TabsTrigger value="out">Out of stock ({outOfStock.length})</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <InventoryTable
            products={tracked}
            emptyTitle="Nothing tracked yet"
            emptyDescription="Products with stock tracking switched on appear here."
          />
        </TabsContent>
        <TabsContent value="low">
          <InventoryTable
            products={lowStock}
            emptyTitle="Nothing running low"
            emptyDescription="Every tracked product is above its alert threshold."
          />
        </TabsContent>
        <TabsContent value="out">
          <InventoryTable
            products={outOfStock}
            emptyTitle="Nothing is out of stock"
            emptyDescription="Every tracked product has stock available."
          />
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4" /> Stock ledger
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {movements.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    compact
                    icon={History}
                    title="No movements recorded"
                    description="Sales, cancellations and manual adjustments will all be logged here."
                  />
                </div>
              ) : (
                <ul className="divide-y border-t">
                  {movements.map((movement) => (
                    <li key={movement.id} className="flex items-center gap-3 px-5 py-3">
                      <Badge variant={movement.change > 0 ? 'success' : 'destructive'} className="shrink-0 tabular-nums">
                        {movement.change > 0 ? '+' : ''}
                        {movement.change}
                      </Badge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {movement.product?.name ?? 'Deleted product'}
                          {movement.variant ? ` · ${movement.variant.name}` : ''}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {movement.reason.replace(/_/g, ' ')}
                          {movement.note ? ` — ${movement.note}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm tabular-nums">{movement.stock_after} left</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(movement.created_at)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </VendorShell>
  );
}
