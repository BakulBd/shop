import type { Metadata } from 'next';

import { requireVendor } from '@/lib/auth/session';
import { listVendorReviews } from '@/lib/queries/vendor';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { VendorReviewList } from '@/components/dashboard/vendor-review-list';
import { StatCard } from '@/components/dashboard/stat-card';
import { MessageSquare, Star, ThumbsUp } from 'lucide-react';

export const metadata: Metadata = { title: 'Reviews' };

export default async function VendorReviewsPage() {
  const session = await requireVendor('/vendor/reviews');
  const reviews = await listVendorReviews(session.shop!.id, 100);

  const average =
    reviews.length > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const verified = reviews.filter((r) => r.verified_purchase).length;
  const unanswered = reviews.filter((r) => !r.vendor_reply).length;

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Reviews"
        description="What customers say about your products, and your public replies."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Average rating"
          value={average > 0 ? average.toFixed(1) : '—'}
          icon={Star}
          hint={`${reviews.length} review${reviews.length === 1 ? '' : 's'}`}
        />
        <StatCard label="Verified purchases" value={verified} icon={ThumbsUp} tone="success" />
        <StatCard
          label="Awaiting a reply"
          value={unanswered}
          icon={MessageSquare}
          tone={unanswered > 0 ? 'warning' : 'default'}
        />
      </div>

      <VendorReviewList reviews={reviews} />
    </VendorShell>
  );
}
