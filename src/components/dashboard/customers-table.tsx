'use client';

import { Users } from 'lucide-react';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate, initials } from '@/lib/utils';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';

export interface VendorCustomerRow {
  user_id: string;
  full_name: string;
  orders: number;
  total_spent: number;
  last_order: string;
}

export function VendorCustomersTable({
  customers,
  currency,
}: {
  customers: VendorCustomerRow[];
  currency: CurrencyConfig;
}) {
  const columns: Column<VendorCustomerRow>[] = [
    {
      key: 'name',
      header: 'Customer',
      primary: true,
      cell: (row) => (
        <div className="flex items-center gap-3">
          <Avatar className="size-8">
            <AvatarFallback>{initials(row.full_name)}</AvatarFallback>
          </Avatar>
          <span className="font-medium">{row.full_name}</span>
        </div>
      ),
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      cell: (row) => <span className="tabular-nums">{row.orders}</span>,
    },
    {
      key: 'spent',
      header: 'Spent with you',
      align: 'right',
      cell: (row) => (
        <span className="font-medium tabular-nums">{formatMoney(row.total_spent, currency)}</span>
      ),
    },
    {
      key: 'last',
      header: 'Last order',
      align: 'right',
      mobileHidden: true,
      cell: (row) => <span className="text-muted-foreground">{formatDate(row.last_order)}</span>,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={customers}
      rowKey={(c) => c.user_id}
      caption="Customers"
      empty={
        <EmptyState
          icon={Users}
          title="No customers yet"
          description="As soon as someone orders from your shop, they show up here with their order count and lifetime spend."
          action={{ label: 'View my products', href: '/vendor/products' }}
        />
      }
    />
  );
}
