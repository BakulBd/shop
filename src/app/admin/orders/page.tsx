import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Search } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listAllOrders } from '@/lib/queries/admin';
import { getSettings } from '@/lib/config/settings';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { AdminOrdersTable } from '@/components/dashboard/orders-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';

export const metadata: Metadata = { title: 'Orders' };

const TABS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

interface PageProps {
  searchParams: Promise<{ q?: string; status?: string; payment?: string; page?: string }>;
}

export default async function AdminOrdersPage({ searchParams }: PageProps) {
  const session = await requireAdmin('orders.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);

  const [{ orders, total, totalPages }, settings] = await Promise.all([
    listAllOrders({
      q: params.q,
      status: params.status || undefined,
      paymentStatus: params.payment || undefined,
      page,
      limit: 20,
    }),
    getSettings(),
  ]);
  const currency = settings.currency;

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Orders"
        description={`${total} order${total === 1 ? '' : 's'}. Fulfilment happens per shop — open an order to see each vendor's progress.`}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filter orders" className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = (params.status ?? '') === tab.value;
            const query = new URLSearchParams();
            if (tab.value) query.set('status', tab.value);
            if (params.q) query.set('q', params.q);
            return (
              <Link
                key={tab.value || 'all'}
                href={`/admin/orders${query.toString() ? `?${query}` : ''}`}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <form className="ml-auto flex gap-2" role="search">
          {params.status && <input type="hidden" name="status" value={params.status} />}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              defaultValue={params.q}
              placeholder="Order number"
              className="h-9 w-44 pl-8 sm:w-56"
              aria-label="Search orders"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      </div>

      <AdminOrdersTable orders={orders} currency={currency} query={params.q} />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
