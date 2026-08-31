import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Search, Store } from 'lucide-react';

import { requireAdmin, sessionCan } from '@/lib/auth/session';
import { listAllShops } from '@/lib/queries/admin';
import { getSettings } from '@/lib/config/settings';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ShopAdminTable } from '@/components/dashboard/shop-admin-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';

export const metadata: Metadata = { title: 'Shops' };

const TABS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'pending', label: 'Pending' },
  { value: 'closed', label: 'Closed' },
];

interface PageProps {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}

export default async function AdminShopsPage({ searchParams }: PageProps) {
  const session = await requireAdmin('shops.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);

  const [{ shops, total, totalPages }, settings] = await Promise.all([
    listAllShops({ q: params.q, status: params.status || undefined, page, limit: 20 }),
    getSettings(),
  ]);

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader title="Shops" description={`${total} shop${total === 1 ? '' : 's'} on the marketplace.`} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filter shops" className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = (params.status ?? '') === tab.value;
            const query = new URLSearchParams();
            if (tab.value) query.set('status', tab.value);
            if (params.q) query.set('q', params.q);
            return (
              <Link
                key={tab.value || 'all'}
                href={`/admin/shops${query.toString() ? `?${query}` : ''}`}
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
              placeholder="Shop name"
              className="h-9 w-44 pl-8 sm:w-56"
              aria-label="Search shops"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      </div>

      <ShopAdminTable
        shops={shops}
        currency={settings.currency}
        canApprove={sessionCan(session, 'shops.approve')}
        empty={
          <EmptyState
            icon={Store}
            title={params.q ? `No shop matches “${params.q}”` : 'No shops in this view'}
            description={
              params.q
                ? 'Try part of the shop name.'
                : 'Approve a vendor application to create the first shop.'
            }
            action={{ label: 'Review applications', href: '/admin/applications' }}
            secondaryAction={params.q ? { label: 'Clear search', href: '/admin/shops' } : undefined}
          />
        }
      />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
