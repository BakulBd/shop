import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, BadgeCheck, BarChart3, Boxes, Store, Tag, Wallet } from 'lucide-react';

import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Selling guide',
  description: `How to open a shop and start selling on ${siteConfig.name}.`,
  alternates: { canonical: '/help/selling' },
};

export const revalidate = 3600;

export default async function SellingGuidePage() {
  const settings = await getSettings();

  const steps = [
    {
      title: 'Create a normal account',
      copy: 'You sell with the same account you shop with — there is no separate vendor login.',
    },
    {
      title: 'Submit an application',
      copy: 'Tell us your business name, what you sell and how to reach you. It takes a couple of minutes.',
    },
    {
      title: 'Get reviewed',
      copy: 'An administrator checks your details, usually within two business days. You are notified either way.',
    },
    {
      title: 'Your shop goes live',
      copy: 'On approval your role changes to vendor and your public shop page is created automatically.',
    },
    {
      title: 'List and sell',
      copy: 'Add products with photos, variants and stock levels, then fulfil orders from your dashboard.',
    },
  ];

  const features = [
    { icon: Wallet, title: 'No listing fees', copy: 'Publish as many products as you like.' },
    { icon: Store, title: 'A public shop page', copy: 'Your own logo, banner, categories and web address.' },
    { icon: Boxes, title: 'Stock control', copy: 'Variants, low-stock alerts and an append-only stock ledger.' },
    { icon: Tag, title: 'Your own coupons', copy: 'Discount codes that only apply to your products.' },
    { icon: BarChart3, title: 'Real analytics', copy: 'Revenue, best sellers and customers — all computed server-side.' },
    { icon: BadgeCheck, title: 'Verified badge', copy: 'Buyers can see every vendor was reviewed before listing.' },
  ];

  return (
    <div className="container max-w-4xl py-10">
      <h1 className="font-display text-3xl font-bold">Selling on {settings.site.name}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        A marketplace built for small businesses: keep your own storefront, set your own prices and
        run your own promotions, with the traffic of a shared catalogue behind you.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/vendor/apply">
            Apply to sell
            <ArrowRight className="size-4" />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/shops">See existing shops</Link>
        </Button>
      </div>

      <h2 className="mt-12 font-display text-xl font-bold">How it works</h2>
      <ol className="mt-4 space-y-3">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-4 rounded-xl border bg-card p-4">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              {i + 1}
            </span>
            <div>
              <p className="font-medium">{step.title}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{step.copy}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-12 font-display text-xl font-bold">What you get</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ icon: Icon, title, copy }) => (
          <div key={title} className="rounded-xl border bg-card p-4">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <p className="mt-3 font-medium">{title}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{copy}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-12 font-display text-xl font-bold">Good to know</h2>
      <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
        <li className="flex gap-2.5">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          You only ever see your own orders and customers. Other vendors&rsquo; data is invisible to
          you, and yours to them — enforced by the database, not just the interface.
        </li>
        <li className="flex gap-2.5">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          Your cost prices and margins are private. They are never sent to shoppers, at any point.
        </li>
        <li className="flex gap-2.5">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          {settings.moderation.product_approval_required
            ? 'New and edited products are reviewed by an administrator before they go live.'
            : 'Products go live as soon as you publish them — no waiting for approval.'}
        </li>
        <li className="flex gap-2.5">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          Customers pay cash on delivery today. Card and wallet payments are already wired into
          checkout and switch on without any change to your shop.
        </li>
      </ul>
    </div>
  );
}
