'use client';

import * as React from 'react';
import Image from 'next/image';
import { BadgeCheck, Camera, Loader2, ThumbsDown, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';

import { voteReview } from '@/lib/actions/engagement';
import type { ReviewPage, ReviewSort } from '@/lib/queries/engagement';
import { useAuth } from '@/components/auth-context';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Rating } from '@/components/ui/rating';
import { EmptyState } from '@/components/ui/empty-state';

const SORTS: { value: ReviewSort; label: string }[] = [
  { value: 'helpful', label: 'Most helpful' },
  { value: 'recent', label: 'Newest' },
  { value: 'rating_high', label: 'Highest rated' },
  { value: 'rating_low', label: 'Lowest rated' },
];

/**
 * The review section.
 *
 * On any large marketplace this is the most-read part of a product page, and a
 * flat newest-first list wastes it. The three-star review explaining *why* is
 * worth more than twenty saying "good", so the default sort is by net
 * helpfulness and the filters make the critical ones findable rather than
 * buried.
 *
 * Filtering is done here rather than on the server for the first page: the
 * facet counts arrive with the data, so switching filters is instant and a
 * filter leading to an empty list is visible before it is pressed.
 */
export function ReviewBoard({
  productId,
  initial,
}: {
  productId: string;
  initial: ReviewPage;
}) {
  const { isAuthenticated } = useAuth();
  const [page, setPage] = React.useState(initial);
  const [sort, setSort] = React.useState<ReviewSort>('helpful');
  const [rating, setRating] = React.useState<number | null>(null);
  const [photosOnly, setPhotosOnly] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [voting, setVoting] = React.useState<string | null>(null);

  const load = React.useCallback(
    async (next: { sort: ReviewSort; rating: number | null; photos: boolean }) => {
      setLoading(true);
      const params = new URLSearchParams({
        product: productId,
        sort: next.sort,
        photos: String(next.photos),
      });
      if (next.rating) params.set('rating', String(next.rating));

      try {
        const response = await fetch(`/api/reviews?${params}`);
        if (response.ok) setPage((await response.json()) as ReviewPage);
      } finally {
        setLoading(false);
      }
    },
    [productId],
  );

  function apply(patch: Partial<{ sort: ReviewSort; rating: number | null; photos: boolean }>) {
    const next = {
      sort: patch.sort ?? sort,
      rating: patch.rating !== undefined ? patch.rating : rating,
      photos: patch.photos ?? photosOnly,
    };
    setSort(next.sort);
    setRating(next.rating);
    setPhotosOnly(next.photos);
    void load(next);
  }

  async function vote(reviewId: string, helpful: boolean) {
    if (!isAuthenticated) {
      toast.error('Sign in to say whether a review helped you');
      return;
    }
    setVoting(reviewId);
    const result = await voteReview(reviewId, helpful);
    setVoting(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    // Applied locally rather than refetching: the whole list would jump under
    // the reader's cursor for a change to one row.
    setPage((current) => ({
      ...current,
      reviews: current.reviews.map((review) => {
        if (review.id !== reviewId) return review;
        const had = review.my_vote;
        const now = result.data.vote;
        const delta = (was: boolean) =>
          (now === was ? 1 : 0) - (had === was ? 1 : 0);
        return {
          ...review,
          my_vote: now,
          helpful_count: Math.max(review.helpful_count + delta(true), 0),
          unhelpful_count: Math.max(review.unhelpful_count + delta(false), 0),
        };
      }),
    }));
  }

  const total = Number(page.total);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {/* Facet counts come with the data, so a filter never leads somewhere
            empty without saying so first. */}
        <Button
          size="sm"
          variant={rating === null && !photosOnly ? 'default' : 'outline'}
          onClick={() => apply({ rating: null, photos: false })}
        >
          All {total > 0 && `(${total})`}
        </Button>

        {[5, 4, 3, 2, 1].map((star) => {
          const count = Number(page.breakdown[String(star)] ?? 0);
          if (!count) return null;
          return (
            <Button
              key={star}
              size="sm"
              variant={rating === star ? 'default' : 'outline'}
              onClick={() => apply({ rating: rating === star ? null : star })}
            >
              {star}★ ({count})
            </Button>
          );
        })}

        {page.with_photos > 0 && (
          <Button
            size="sm"
            variant={photosOnly ? 'default' : 'outline'}
            onClick={() => apply({ photos: !photosOnly })}
          >
            <Camera className="size-3.5" />
            With photos ({page.with_photos})
          </Button>
        )}

        <div className="ml-auto flex items-center gap-2">
          {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          <label htmlFor="review-sort" className="sr-only">Sort reviews</label>
          <select
            id="review-sort"
            value={sort}
            onChange={(event) => apply({ sort: event.target.value as ReviewSort })}
            className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      </div>

      {page.reviews.length === 0 ? (
        <EmptyState
          compact
          illustration="reviews"
          title={rating || photosOnly ? 'Nothing matches that filter' : 'No reviews yet'}
          description={
            rating || photosOnly
              ? 'Try a different rating, or clear the filter to see everything.'
              : 'Reviews come only from people who bought and received the product, so there are none until the first delivery.'
          }
        />
      ) : (
        <ul className="space-y-4">
          {page.reviews.map((review) => (
            <li key={review.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Rating value={review.rating} />
                {review.verified_purchase && (
                  <Badge variant="success">
                    <BadgeCheck className="size-3.5" aria-hidden="true" /> Verified purchase
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  {review.author} · {formatDate(review.created_at)}
                </span>
              </div>

              {review.title && <p className="mt-2 font-medium">{review.title}</p>}
              {review.content && (
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {review.content}
                </p>
              )}

              {review.images.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {review.images.slice(0, 6).map((src) => (
                    <li key={src} className="relative size-16 overflow-hidden rounded-lg border">
                      <Image src={src} alt="" fill sizes="64px" className="object-cover" />
                    </li>
                  ))}
                </ul>
              )}

              {review.vendor_reply && (
                <div className="mt-3 rounded-lg border-l-2 border-primary bg-primary-soft/40 p-3">
                  <p className="text-xs font-medium">Reply from the shop</p>
                  <p className="mt-1 text-sm">{review.vendor_reply}</p>
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Was this helpful?</span>
                <Button
                  size="sm"
                  variant={review.my_vote === true ? 'default' : 'ghost'}
                  disabled={voting === review.id}
                  onClick={() => void vote(review.id, true)}
                  aria-pressed={review.my_vote === true}
                >
                  <ThumbsUp className="size-3.5" />
                  {review.helpful_count > 0 && review.helpful_count}
                </Button>
                <Button
                  size="sm"
                  variant={review.my_vote === false ? 'default' : 'ghost'}
                  disabled={voting === review.id}
                  onClick={() => void vote(review.id, false)}
                  aria-pressed={review.my_vote === false}
                  aria-label="Not helpful"
                >
                  <ThumbsDown className="size-3.5" />
                  {review.unhelpful_count > 0 && review.unhelpful_count}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
