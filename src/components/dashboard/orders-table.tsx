'use client';

import { ShoppingCart } from 'lucide-react';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import type { Order } from '@/types/database';

type Row = Order & { order_shops: { shop: { name: string } }[] };

export function AdminOrdersTable({
  orders,
  currency,
  query,
}: {
  orders: Row[];
  currency: CurrencyConfig;
  query?: string;
}) {
  const columns: Column<Row>[] = [
    {
      key: 'order',
      header: 'Order',
      primary: true,
      cell: (order) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{order.order_number}</p>
          <p className="truncate text-xs text-muted-foreground">
            {order.shipping_address_snapshot?.full_name ?? 'Customer'} ·{' '}
            {order.order_shops?.length ?? 0} shop
            {(order.order_shops?.length ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.order_status} /> },
    { key: 'payment', header: 'Payment', cell: (o) => <StatusBadge status={o.payment_status} /> },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      cell: (o) => <span className="font-medium tabular-nums">{formatMoney(o.total, currency)}</span>,
    },
    {
      key: 'placed',
      header: 'Placed',
      align: 'right',
      mobileHidden: true,
      cell: (o) => <span className="text-muted-foreground">{formatDate(o.created_at)}</span>,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={orders}
      rowKey={(o) => o.id}
      caption="Orders"
      empty={
        <EmptyState
          icon={ShoppingCart}
          title={query ? `No order matches “${query}”` : 'No orders in this view'}
          description={
            query
              ? 'Search by the full order number, for example BZ-2601-100042.'
              : 'Orders appear here the moment a customer completes checkout.'
          }
          action={{ label: 'Show all orders', href: '/admin/orders' }}
        />
      }
    />
  );
}
