import Image from 'next/image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Star } from 'lucide-react';

import { getReviewableItems } from '@/lib/queries/orders';
import { createClient } from '@/lib/supabase/server';
import { formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { WriteReviewDialog } from '@/components/storefront/reviews';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Rating } from '@/components/ui/rating';
import { StatusBadge } from '@/components/ui/status-badge';
import { Button } from '@/components/ui/button';
import type { Review } from '@/types/database';

export const metadata: Metadata = { title: 'Reviews' };

export default async function MyReviewsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [pending, mine] = await Promise.all([
    getReviewableItems(),
    supabase
      .from('reviews')
      .select('id, rating, title, content, status, created_at, vendor_reply, product:products(id, name, slug)')
      .eq('user_id', user!.id)
      .order('created_at', { ascending: false }),
  ]);

  const reviews = (mine.data ?? []) as unknown as (Review & {
    product: { id: string; name: string; slug: string } | null;
  })[];

  return (
    <>
      <PageHeader
        title="Your reviews"
        description="Rate what you have received, and see how vendors replied."
      />

      {pending.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Star className="size-4 text-accent" />
              Waiting for your review ({pending.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y border-t">
              {pending.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                    {item.image_url_snapshot && (
                      <Image src={item.image_url_snapshot} alt="" fill sizes="48px" className="object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.product_name_snapshot}</p>
                    <p className="text-xs text-muted-foreground">Order {item.order.order_number}</p>
                  </div>
                  <WriteReviewDialog
                    productId={item.product_id!}
                    productName={item.product_name_snapshot}
                    trigger={
                      <Button size="sm">
                        <Star className="size-4" /> Review
                      </Button>
                    }
                  />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {reviews.length === 0 ? (
        <EmptyState
          illustration="reviews"
          title="You have not written a review yet"
          description="Once an order is delivered you can rate what you bought — verified reviews help other shoppers decide."
          action={{ label: 'View my orders', href: '/account/orders' }}
        />
      ) : (
        <ul className="space-y-4">
          {reviews.map((review) => (
            <li key={review.id} className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  {review.product ? (
                    <Link
                      href={`/products/${review.product.slug}`}
                      className="font-medium hover:text-primary"
                    >
                      {review.product.name}
                    </Link>
                  ) : (
                    <p className="font-medium">Product no longer listed</p>
                  )}
                  <div className="mt-1.5 flex items-center gap-2">
                    <Rating value={review.rating} />
                    <span className="text-xs text-muted-foreground">{formatDate(review.created_at)}</span>
                  </div>
                </div>
                <StatusBadge status={review.status} />
              </div>

              {review.title && <p className="mt-3 font-medium">{review.title}</p>}
              {review.content && (
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{review.content}</p>
              )}

              {review.vendor_reply && (
                <div className="mt-3 rounded-lg border-l-2 border-primary bg-muted/60 p-3">
                  <p className="text-xs font-semibold text-primary">Response from the shop</p>
                  <p className="mt-1 text-sm text-muted-foreground">{review.vendor_reply}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
