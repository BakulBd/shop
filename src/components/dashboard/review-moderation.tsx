'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, MessageSquare, X } from 'lucide-react';
import { toast } from 'sonner';

import { formatDate } from '@/lib/utils';
import { moderateReview } from '@/lib/actions/admin';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Rating } from '@/components/ui/rating';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import type { Review, ReviewStatus } from '@/types/database';

type Row = Review & {
  product: { id: string; name: string; slug: string } | null;
  shop: { id: string; name: string } | null;
  author: { full_name: string | null } | null;
};

export function ReviewModerationList({ reviews }: { reviews: Row[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  async function moderate(review: Row, status: ReviewStatus) {
    setPendingId(review.id);
    const result = await moderateReview(review.id, status);
    if (result.ok) {
      toast.success(result.message ?? 'Review updated');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPendingId(null);
  }

  if (!reviews.length) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="Nothing to moderate"
        description="Reviews appear here as customers write them. Only buyers of a delivered order can post one, which keeps the volume manageable."
      />
    );
  }

  return (
    <ul className="space-y-3">
      {reviews.map((review) => (
        <li key={review.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{review.author?.full_name ?? 'Customer'}</span>
                {review.verified_purchase && <Badge variant="success">Verified</Badge>}
                <StatusBadge status={review.status} />
                <span className="text-xs text-muted-foreground">{formatDate(review.created_at)}</span>
              </div>

              {review.product && (
                <Link
                  href={`/products/${review.product.slug}`}
                  className="mt-0.5 block truncate text-xs text-muted-foreground hover:text-primary"
                >
                  {review.product.name}
                  {review.shop ? ` · ${review.shop.name}` : ''}
                </Link>
              )}

              <div className="mt-2">
                <Rating value={review.rating} size="md" />
              </div>

              {review.title && <p className="mt-2 font-medium">{review.title}</p>}
              {review.content && (
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {review.content}
                </p>
              )}
              {review.vendor_reply && (
                <p className="mt-2 rounded-lg border-l-2 border-primary bg-muted/60 p-2.5 text-sm text-muted-foreground">
                  <span className="font-medium text-primary">Vendor reply: </span>
                  {review.vendor_reply}
                </p>
              )}
            </div>

            <div className="flex shrink-0 gap-2">
              {review.status !== 'approved' && (
                <Button
                  size="sm"
                  onClick={() => moderate(review, 'approved')}
                  loading={pendingId === review.id}
                >
                  <Check className="size-4" /> Approve
                </Button>
              )}
              {review.status !== 'rejected' && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:bg-destructive/10"
                  onClick={() => moderate(review, 'rejected')}
                  loading={pendingId === review.id}
                >
                  <X className="size-4" /> Reject
                </Button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
