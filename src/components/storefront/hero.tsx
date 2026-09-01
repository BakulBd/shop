import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Sparkles, Store } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { AuroraMesh, Weave } from '@/components/graphics/patterns';
import { GeneratedArt } from '@/components/graphics/placeholder';
import { Logomark } from '@/components/graphics/logo';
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
    <section className="relative overflow-hidden border-b bg-background">
      {/* Three layers, in order: colour, texture, then a fade so the type at
          the bottom never has to compete with either. A single CSS gradient at
          this width bands visibly on a wide display; blurred shapes do not. */}
      <AuroraMesh id="hero-mesh" className="opacity-90" />
      <Weave id="hero-weave" className="text-foreground" opacity={0.05} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-background/40 to-background"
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
            /* No banner uploaded yet. Rather than an apology in a grey box,
               this draws the proposition: three shops' goods, one basket. It
               is generated art, so a fresh install looks finished. */
            <div className="relative flex size-full items-center justify-center bg-gradient-to-br from-primary-soft/70 via-card to-accent-soft/50 p-8">
              <Weave id="hero-panel-weave" className="text-primary" opacity={0.08} />

              <div className="relative w-full max-w-sm">
                {/* Three tiles, fanned, each from a different "shop". */}
                {[
                  { seed: 'lumen-audio', rotate: '-8deg', x: '-14%', y: '4%', z: 'z-10' },
                  { seed: 'verde-home', rotate: '6deg', x: '16%', y: '-2%', z: 'z-20' },
                  { seed: 'thread-grain', rotate: '-2deg', x: '2%', y: '14%', z: 'z-30' },
                ].map((tile) => (
                  <span
                    key={tile.seed}
                    aria-hidden="true"
                    className={`absolute left-1/2 top-1/2 size-32 overflow-hidden rounded-2xl border bg-card shadow-lg ${tile.z}`}
                    style={{
                      transform: `translate(calc(-50% + ${tile.x}), calc(-50% + ${tile.y})) rotate(${tile.rotate})`,
                    }}
                  >
                    <GeneratedArt seed={tile.seed} />
                  </span>
                ))}

                {/* The basket they land in. */}
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 top-1/2 z-40 flex size-20 -translate-x-1/2 translate-y-[4.5rem] items-center justify-center rounded-2xl bg-primary p-4 text-primary-foreground shadow-pop ring-1 ring-inset ring-white/15"
                >
                  <Logomark />
                </span>
              </div>

              <ul className="absolute inset-x-6 bottom-6 space-y-1.5">
                {[
                  { icon: BadgeCheck, text: 'Every vendor reviewed before their first sale' },
                  { icon: Store, text: 'Several shops, one checkout' },
                  { icon: Sparkles, text: 'Prices verified the moment you order' },
                ].map(({ icon: Icon, text }) => (
                  <li
                    key={text}
                    className="flex items-center gap-2.5 rounded-lg border bg-background/80 px-3 py-2 backdrop-blur-sm"
                  >
                    <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <p className="text-xs font-medium">{text}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
