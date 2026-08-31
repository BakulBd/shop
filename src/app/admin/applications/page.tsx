import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { UserCheck } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listApplications } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ApplicationCard } from '@/components/dashboard/application-review';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Vendor applications' };

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'more_info_requested', label: 'Info requested' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: '', label: 'All' },
];

interface PageProps {
  searchParams: Promise<{ status?: string; page?: string }>;
}

export default async function AdminApplicationsPage({ searchParams }: PageProps) {
  const session = await requireAdmin('shops.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const status = params.status === undefined ? 'pending' : params.status || undefined;

  const { applications, total, totalPages } = await listApplications({ status, page, limit: 10 });

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Vendor applications"
        description="Approving an application promotes the user to vendor and creates their shop atomically."
      />

      <nav aria-label="Filter applications" className="mb-5 flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const active = (params.status ?? 'pending') === tab.value;
          return (
            <Link
              key={tab.value || 'all'}
              href={tab.value ? `/admin/applications?status=${tab.value}` : '/admin/applications?status='}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {applications.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={status === 'pending' ? 'No applications waiting' : 'Nothing here'}
          description={
            status === 'pending'
              ? 'Every vendor application has been reviewed. New ones will appear here automatically.'
              : 'Try a different filter to see other applications.'
          }
          action={{ label: 'View all applications', href: '/admin/applications?status=' }}
        />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {total} application{total === 1 ? '' : 's'}
          </p>
          {applications.map((application) => (
            <ApplicationCard key={application.id} application={application} />
          ))}
          <Suspense fallback={null}>
            <Pagination page={page} totalPages={totalPages} className="mt-8" />
          </Suspense>
        </div>
      )}
    </AdminShell>
  );
}
