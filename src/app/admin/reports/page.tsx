import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';

import { requireAdmin, sessionCan } from '@/lib/auth/session';
import { listReports } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ReportList } from '@/components/dashboard/report-list';
import { Pagination } from '@/components/ui/pagination';

export const metadata: Metadata = { title: 'Reports' };

const TABS = [
  { value: 'open', label: 'Open' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: '', label: 'All' },
];

interface PageProps {
  searchParams: Promise<{ status?: string; page?: string }>;
}

export default async function AdminReportsPage({ searchParams }: PageProps) {
  const session = await requireAdmin('reports.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const status = params.status === undefined ? 'open' : params.status || undefined;

  const { reports, total, totalPages } = await listReports({ status, page, limit: 20 });

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Reports"
        description={`${total} report${total === 1 ? '' : 's'} submitted by customers.`}
      />

      <nav aria-label="Filter reports" className="mb-5 flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const active = (params.status ?? 'open') === tab.value;
          return (
            <Link
              key={tab.value || 'all'}
              href={tab.value ? `/admin/reports?status=${tab.value}` : '/admin/reports?status='}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      <ReportList reports={reports} canWrite={sessionCan(session, 'reports.write')} />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
