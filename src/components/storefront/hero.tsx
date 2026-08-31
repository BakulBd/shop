import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Sparkles, Store } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { Banner } from '@/types/database';

/**
 * Editorial hero.
 *
 * Content comes from the `banners` table so admins can change the message
 * without a deploy; the copy below is only the fallback for a fresh install.
 */
export function Hero({
  banner,
  stats,
}: {
  banner?: Banner;
  stats: { shops: number; products: number; categories: number };
}) {
  const title = banner?.title ?? 'Every maker. One marketplace.';
  const subtitle =
    banner?.subtitle ??
    'Thousands of products from independent, verified shops — searched, compared and delivered in one basket.';
  const ctaLabel = banner?.cta_label ?? 'Start browsing';
  const ctaHref = banner?.link ?? '/products';

  return (
    <section className="relative overflow-hidden border-b bg-gradient-to-b from-primary-soft/60 via-background to-background">
      {/* A single soft shape rather than a busy gradient wash. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full bg-accent/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -left-24 size-[24rem] rounded-full bg-primary/10 blur-3xl"
      />

      <div className="container relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:py-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium shadow-xs">
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
            {stats.shops} verified shops · {stats.products} products
          </p>

          <h1 className="mt-5 text-balance font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            {title}
          </h1>

          <p className="mt-4 max-w-xl text-pretty text-base text-muted-foreground sm:text-lg">
            {subtitle}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href={ctaHref}>
                {ctaLabel}
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/vendor/apply">
                <Store className="size-4" />
                Open your shop
              </Link>
            </Button>
          </div>

          <dl className="mt-9 grid max-w-md grid-cols-3 gap-4 border-t pt-5">
            {[
              { label: 'Shops', value: stats.shops },
              { label: 'Products', value: stats.products },
              { label: 'Categories', value: stats.categories },
            ].map((stat) => (
              <div key={stat.label}>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">{stat.label}</dt>
                <dd className="font-display text-2xl font-bold tabular-nums">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative hidden aspect-[4/3] overflow-hidden rounded-2xl border shadow-pop lg:block">
          {banner?.image_url ? (
            <Image
              src={banner.image_url}
              alt=""
              fill
              priority
              sizes="(max-width: 1024px) 0px, 45vw"
              className="object-cover"
            />
          ) : (
            <div className="flex size-full flex-col justify-between bg-card p-8">
              <div className="space-y-3">
                {[
                  { icon: BadgeCheck, text: 'Every vendor reviewed before their first sale' },
                  { icon: Store, text: 'Buy from several shops in one checkout' },
                  { icon: Sparkles, text: 'Prices and stock verified at the moment you order' },
                ].map(({ icon: Icon, text }) => (
                  <div key={text} className="flex items-start gap-3 rounded-lg border bg-background p-4">
                    <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <p className="text-sm">{text}</p>
                  </div>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                Add a hero image from{' '}
                <span className="font-medium text-foreground">Admin → Banners</span> to replace this
                panel.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
