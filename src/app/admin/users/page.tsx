import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Search } from 'lucide-react';

import { requireAdmin, sessionCan } from '@/lib/auth/session';
import { listUsers } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { UsersTable } from '@/components/dashboard/users-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import type { AppRole } from '@/types/database';

export const metadata: Metadata = { title: 'Users' };

const ROLE_TABS = [
  { value: '', label: 'All' },
  { value: 'customer', label: 'Customers' },
  { value: 'vendor', label: 'Vendors' },
  { value: 'admin', label: 'Admins' },
  { value: 'super_admin', label: 'Super admins' },
];

interface PageProps {
  searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string }>;
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const session = await requireAdmin('users.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const role = ROLE_TABS.some((t) => t.value && t.value === params.role)
    ? (params.role as AppRole)
    : undefined;

  const { users, total, totalPages } = await listUsers({
    q: params.q,
    role,
    status: params.status,
    page,
    limit: 20,
  });

  const canWrite = sessionCan(session, 'users.write');
  const isSuperAdmin = session.profile!.role === 'super_admin';

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader title="Users" description={`${total} account${total === 1 ? '' : 's'} on the platform.`} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filter by role" className="flex flex-wrap gap-1.5">
          {ROLE_TABS.map((tab) => {
            const active = (params.role ?? '') === tab.value;
            const query = new URLSearchParams();
            if (tab.value) query.set('role', tab.value);
            if (params.q) query.set('q', params.q);
            return (
              <Link
                key={tab.value || 'all'}
                href={`/admin/users${query.toString() ? `?${query}` : ''}`}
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
          {params.role && <input type="hidden" name="role" value={params.role} />}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              defaultValue={params.q}
              placeholder="Name or email"
              className="h-9 w-44 pl-8 sm:w-56"
              aria-label="Search users"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      </div>

      <UsersTable
        users={users}
        isSuperAdmin={isSuperAdmin}
        canWrite={canWrite}
        query={params.q}
      />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
