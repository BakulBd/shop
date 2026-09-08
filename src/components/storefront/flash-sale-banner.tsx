'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flame, Timer } from 'lucide-react';

import type { FlashSale } from '@/lib/queries/merchandising';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { Countdown } from '@/components/storefront/countdown';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { GeneratedArt } from '@/components/graphics/placeholder';

/**
 * A live campaign on the storefront.
 *
 * Two properties keep this honest, and both are load-bearing:
 *
 *   The countdown runs to the campaign's real `ends_at`, and when it reaches
 *   zero the component refreshes rather than sitting on an expired price. The
 *   price would revert at checkout anyway — this stops the page lying in the
 *   meantime.
 *
 *   "N left" is only rendered when the campaign genuinely has a unit cap and
 *   the remainder is genuinely small. A product with no cap shows no number,
 *   because there is no number to show.
 */
export function FlashSaleBanner({
  sale,
  currency,
}: {
  sale: FlashSale;
  currency: CurrencyConfig;
}) {
  const router = useRouter();

  return (
    <section
      aria-labelledby={`flash-${sale.id}`}
      className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-accent-soft via-card to-primary-soft/50"
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.35]">
        <GeneratedArt seed={sale.slug} className="bg-transparent" />
      </span>

      <div className="relative p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Badge variant="destructive" className="mb-2">
              <Flame className="size-3.5" aria-hidden="true" />
              {sale.best_discount > 0 ? `Up to ${sale.best_discount}% off` : 'Flash sale'}
            </Badge>
            <h2 id={`flash-${sale.id}`} className="font-display text-xl font-bold sm:text-2xl">
              {sale.title}
            </h2>
            {sale.subtitle && (
              <p className="mt-1 text-sm text-muted-foreground">{sale.subtitle}</p>
            )}
          </div>

          <div className="shrink-0 rounded-xl border bg-background/80 px-4 py-2.5 text-center backdrop-blur-sm">
            <p className="flex items-center justify-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <Timer className="size-3.5" aria-hidden="true" /> Ends in
            </p>
            <Countdown
              endsAt={sale.ends_at}
              // The price really does revert; refreshing keeps the page honest
              // rather than leaving a sale badge on a full-price product.
              onExpire={() => router.refresh()}
              className="font-display text-lg font-bold"
            />
          </div>
        </div>

        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {sale.items.slice(0, 4).map((item) => {
            const off = Math.round(
              ((item.original_price - item.sale_price) / item.original_price) * 100,
            );
            // Only a cap that is genuinely nearly exhausted is worth saying.
            const nearlyGone = item.remaining !== null && item.remaining <= 5;

            return (
              <li key={item.product_id}>
                <Link
                  href={`/products/${item.slug}`}
                  className="group block overflow-hidden rounded-xl border bg-card transition-transform duration-200 hover:-translate-y-1"
                >
                  <span className="relative block aspect-square overflow-hidden bg-muted">
                    {item.image_url ? (
                      <Image
                        src={item.image_url}
                        alt=""
                        fill
                        sizes="(max-width: 640px) 45vw, 22vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <GeneratedArt seed={item.product_id} />
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-destructive px-1.5 py-0.5 text-[11px] font-bold text-destructive-foreground">
                      −{off}%
                    </span>
                  </span>

                  <span className="block p-2.5">
                    <span className="line-clamp-1 text-xs font-medium">{item.name}</span>
                    <span className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-display text-sm font-bold">
                        {formatMoney(item.sale_price, currency)}
                      </span>
                      <span className="text-[11px] text-muted-foreground line-through">
                        {formatMoney(item.original_price, currency)}
                      </span>
                    </span>
                    {nearlyGone && (
                      <span className="mt-1 block text-[11px] font-medium text-destructive">
                        {item.remaining === 0
                          ? 'Sold out at this price'
                          : `Only ${item.remaining} left at this price`}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        {sale.item_count > 4 && (
          <div className="mt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={`/products?sale=${sale.slug}`}>
                See all {sale.item_count} products in this sale
              </Link>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
