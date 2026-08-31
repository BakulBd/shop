'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquare, Star, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';

import { cn, formatDate, initials } from '@/lib/utils';
import { submitReview } from '@/lib/actions/account';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Rating } from '@/components/ui/rating';
import { Progress } from '@/components/ui/progress';
import { EmptyState } from '@/components/ui/empty-state';
import { FormError, FormField } from '@/components/ui/form-field';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import type { Review } from '@/types/database';

type ReviewWithAuthor = Review & {
  author: { id?: string; full_name: string | null; avatar_url: string | null } | null;
};

export function ReviewSummary({
  average,
  count,
  breakdown,
}: {
  average: number;
  count: number;
  breakdown: number[];
}) {
  return (
    <div className="flex flex-col gap-6 rounded-xl border bg-card p-5 sm:flex-row sm:items-center">
      <div className="text-center sm:w-40 sm:shrink-0">
        <p className="font-display text-4xl font-bold tabular-nums">{average.toFixed(1)}</p>
        <div className="mt-1.5 flex justify-center">
          <Rating value={average} size="md" />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {count} review{count === 1 ? '' : 's'}
        </p>
      </div>

      <div className="flex-1 space-y-1.5">
        {[5, 4, 3, 2, 1].map((stars) => {
          const n = breakdown[stars - 1] ?? 0;
          const pct = count > 0 ? Math.round((n / count) * 100) : 0;
          return (
            <div key={stars} className="flex items-center gap-3 text-sm">
              <span className="flex w-8 shrink-0 items-center gap-0.5 tabular-nums">
                {stars}
                <Star className="size-3 fill-accent text-accent" aria-hidden="true" />
              </span>
              <Progress value={pct} className="h-1.5 flex-1" indicatorClassName="bg-accent" />
              <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ReviewList({ reviews }: { reviews: ReviewWithAuthor[] }) {
  if (!reviews.length) {
    return (
      <EmptyState
        compact
        icon={MessageSquare}
        title="No reviews yet"
        description="Once someone buys this and it is delivered, their review will show up here."
      />
    );
  }

  return (
    <ul className="divide-y">
      {reviews.map((review) => (
        <li key={review.id} className="py-5 first:pt-0">
          <div className="flex items-start gap-3">
            <Avatar className="size-9 shrink-0">
              {review.author?.avatar_url && <AvatarImage src={review.author.avatar_url} alt="" />}
              <AvatarFallback>{initials(review.author?.full_name)}</AvatarFallback>
            </Avatar>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-medium">{review.author?.full_name ?? 'Customer'}</span>
                {review.verified_purchase && (
                  <Badge variant="success" className="gap-1">
                    <ThumbsUp className="size-3" /> Verified purchase
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">{formatDate(review.created_at)}</span>
              </div>

              <div className="mt-1.5">
                <Rating value={review.rating} size="sm" />
              </div>

              {review.title && <p className="mt-2 font-medium">{review.title}</p>}
              {review.content && (
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{review.content}</p>
              )}

              {review.vendor_reply && (
                <div className="mt-3 rounded-lg border-l-2 border-primary bg-muted/60 p-3">
                  <p className="text-xs font-semibold text-primary">Response from the shop</p>
                  <p className="mt-1 text-sm text-muted-foreground">{review.vendor_reply}</p>
                </div>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function WriteReviewDialog({
  productId,
  productName,
  trigger,
}: {
  productId: string;
  productName: string;
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [rating, setRating] = React.useState(0);
  const [hover, setHover] = React.useState(0);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const result = await submitReview({
      product_id: productId,
      rating,
      title: (formData.get('title') as string) || null,
      content: String(formData.get('content') ?? ''),
    });

    if (result.ok) {
      toast.success(result.message ?? 'Review posted');
      setOpen(false);
      setRating(0);
      router.refresh();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm">
            <Star className="size-4" /> Write a review
          </Button>
        )}
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review {productName}</DialogTitle>
          <DialogDescription>
            Only customers who have received this product can review it.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError message={error} />

          <div>
            <p className="mb-2 text-sm font-medium">
              Your rating <span className="text-destructive">*</span>
            </p>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`${value} star${value === 1 ? '' : 's'}`}
                  onMouseEnter={() => setHover(value)}
                  onMouseLeave={() => setHover(0)}
                  onClick={() => setRating(value)}
                  className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Star
                    className={cn(
                      'size-7 transition-colors',
                      (hover || rating) >= value
                        ? 'fill-accent text-accent'
                        : 'text-muted-foreground/30',
                    )}
                    fill={(hover || rating) >= value ? 'currentColor' : 'none'}
                  />
                </button>
              ))}
            </div>
          </div>

          <FormField id="title" label="Headline" error={fieldErrors.title}>
            <Input name="title" placeholder="Sums up your experience" maxLength={120} disabled={pending} />
          </FormField>

          <FormField
            id="content"
            label="Your review"
            error={fieldErrors.content}
            hint="What did you like or dislike? How did it compare to your expectations?"
            required
          >
            <Textarea name="content" rows={5} required maxLength={4000} disabled={pending} />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingText="Posting…" disabled={rating === 0}>
              Post review
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
