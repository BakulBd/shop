import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth/session';
import { listAllReviews } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ReviewModerationList } from '@/components/dashboard/review-moderation';
import { Pagination } from '@/components/ui/pagination';

export const metadata: Metadata = { title: 'Reviews' };

const TABS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

interface PageProps {
  searchParams: Promise<{ status?: string; page?: string }>;
}

export default async function AdminReviewsPage({ searchParams }: PageProps) {
  const session = await requireAdmin('reviews.moderate');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);

  const { reviews, total, totalPages } = await listAllReviews({
    status: params.status || undefined,
    page,
    limit: 20,
  });

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Reviews"
        description={`${total} review${total === 1 ? '' : 's'}. Only customers with a delivered order can post one.`}
      />

      <nav aria-label="Filter reviews" className="mb-5 flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const active = (params.status ?? '') === tab.value;
          return (
            <Link
              key={tab.value || 'all'}
              href={tab.value ? `/admin/reviews?status=${tab.value}` : '/admin/reviews'}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      <ReviewModerationList reviews={reviews} />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
