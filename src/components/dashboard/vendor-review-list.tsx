'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageSquare, Reply, Star } from 'lucide-react';
import { toast } from 'sonner';

import { formatDate, initials } from '@/lib/utils';
import { replyToReview } from '@/lib/actions/vendor';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Rating } from '@/components/ui/rating';
import { EmptyState } from '@/components/ui/empty-state';
import type { Review } from '@/types/database';

type Row = Review & {
  product: { id: string; name: string; slug: string } | null;
  author: { full_name: string | null; avatar_url: string | null } | null;
};

export function VendorReviewList({ reviews }: { reviews: Row[] }) {
  if (!reviews.length) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No reviews yet"
        description="Customers can review a product once their order has been delivered. Replying publicly is a good way to show you are attentive."
        action={{ label: 'View my products', href: '/vendor/products' }}
      />
    );
  }

  return (
    <ul className="space-y-4">
      {reviews.map((review) => (
        <ReviewCard key={review.id} review={review} />
      ))}
    </ul>
  );
}

function ReviewCard({ review }: { review: Row }) {
  const router = useRouter();
  const [replying, setReplying] = React.useState(false);
  const [reply, setReply] = React.useState(review.vendor_reply ?? '');
  const [pending, setPending] = React.useState(false);

  async function submit() {
    if (pending || reply.trim().length < 2) return;
    setPending(true);

    const result = await replyToReview(review.id, reply.trim());
    if (result.ok) {
      toast.success('Reply posted');
      setReplying(false);
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  return (
    <li className="rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <Avatar className="size-9 shrink-0">
          {review.author?.avatar_url && <AvatarImage src={review.author.avatar_url} alt="" />}
          <AvatarFallback>{initials(review.author?.full_name)}</AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium">{review.author?.full_name ?? 'Customer'}</span>
            {review.verified_purchase && <Badge variant="success">Verified purchase</Badge>}
            <span className="text-xs text-muted-foreground">{formatDate(review.created_at)}</span>
          </div>

          {review.product && (
            <Link
              href={`/products/${review.product.slug}`}
              className="mt-0.5 block truncate text-xs text-muted-foreground hover:text-primary"
            >
              on {review.product.name}
            </Link>
          )}

          <div className="mt-2">
            <Rating value={review.rating} size="md" />
          </div>

          {review.title && <p className="mt-2 font-medium">{review.title}</p>}
          {review.content && (
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{review.content}</p>
          )}

          {review.vendor_reply && !replying && (
            <div className="mt-3 rounded-lg border-l-2 border-primary bg-muted/60 p-3">
              <p className="text-xs font-semibold text-primary">Your reply</p>
              <p className="mt-1 text-sm text-muted-foreground">{review.vendor_reply}</p>
            </div>
          )}

          {replying ? (
            <div className="mt-3 space-y-2">
              <Textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={3}
                maxLength={1000}
                disabled={pending}
                placeholder="Thanks for the feedback — we…"
                aria-label="Your reply"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={submit} loading={pending} loadingText="Posting…">
                  Post reply
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setReplying(false)} disabled={pending}>
                  Cancel
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Your reply is public. You can edit it later, but you cannot change or remove the
                customer&rsquo;s review.
              </p>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => setReplying(true)}
            >
              <Reply className="size-4" />
              {review.vendor_reply ? 'Edit reply' : 'Reply publicly'}
            </Button>
          )}
        </div>

        <div className="hidden shrink-0 text-right sm:block">
          <p className="flex items-center gap-1 font-display text-lg font-bold">
            {review.rating}
            <Star className="size-4 fill-accent text-accent" aria-hidden="true" />
          </p>
        </div>
      </div>
    </li>
  );
}
