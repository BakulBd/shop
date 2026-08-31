import Link from 'next/link';
import type { Metadata } from 'next';
import { LifeBuoy, Mail, Package, Store, Truck, UserCheck } from 'lucide-react';

import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { siteConfig } from '@/lib/config/site';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { breadcrumbLd, faqLd, jsonLdScript } from '@/lib/seo/structured-data';

export const metadata: Metadata = {
  title: 'Help centre',
  description: `Answers to common questions about ordering, delivery, returns and selling on ${siteConfig.name}.`,
  alternates: { canonical: '/help' },
};

export const revalidate = 3600;

export default async function HelpPage() {
  const settings = await getSettings();
  const money = (value: number) => formatMoney(value, settings.currency);

  const faqs = [
    {
      q: 'Can I buy from more than one shop at once?',
      a: `Yes. Add anything you like to one basket and check out once. Behind the scenes the order is split so each shop fulfils its own items, and you follow every shop's progress on a single order page.`,
    },
    {
      q: 'How much does delivery cost?',
      a: `${money(settings.delivery.flat_fee)} as a base fee${
        settings.delivery.per_shop_fee > 0
          ? `, plus ${money(settings.delivery.per_shop_fee)} for each additional shop in the same order`
          : ''
      }${
        settings.delivery.free_over > 0
          ? `. Delivery is free once your order reaches ${money(settings.delivery.free_over)}`
          : ''
      }. The exact figure is calculated at checkout.`,
    },
    {
      q: 'How long will my order take?',
      a: `Most orders arrive within about ${settings.delivery.estimated_days} days. Each shop updates its own status — confirmed, packed, shipped, delivered — and you can see all of it on your order page.`,
    },
    {
      q: 'How do I pay?',
      a: 'Cash on delivery today: you pay the courier when your order arrives, so nothing leaves your account before you have the goods. Card and mobile wallet support is built into the checkout and will be switched on when a payment provider is connected.',
    },
    {
      q: 'Can I cancel an order?',
      a: `Yes, free of charge, while the order is still ${settings.orders.cancel_window_statuses.join(' or ')}. Cancelling puts the stock straight back on sale and notifies every shop involved. Once a shop marks your items as packed it is too late to cancel from the site — contact us instead.`,
    },
    {
      q: 'When can I leave a review?',
      a: 'Once your order has been delivered. That restriction is enforced by the database, not just the interface, which is why every review on the site is from a genuine buyer.',
    },
    {
      q: 'Something is out of stock. Will it come back?',
      a: 'Open the product page and choose "Notify me when available". You will get a notification the moment the vendor restocks it — no need to keep checking.',
    },
    {
      q: 'Is my personal data safe?',
      a: 'Your addresses, cart, orders and notifications are readable only by you. That is enforced at the database level with row-level security, so even a bug in the website cannot expose one customer’s data to another.',
    },
  ];

  const topics = [
    { icon: Truck, title: 'Delivery & returns', copy: 'Fees, timings and how cancellations work.', href: '/help/shipping' },
    { icon: Store, title: 'Selling here', copy: 'How to apply, and what a vendor account gets you.', href: '/help/selling' },
    { icon: Package, title: 'Track an order', copy: 'Live status for every shop in your order.', href: '/account/orders' },
    { icon: UserCheck, title: 'Your account', copy: 'Profile, addresses and password.', href: '/account/profile' },
  ];

  // Only the questions actually rendered below are marked up — marking up
  // answers a visitor cannot see is cloaking.
  const jsonLd = [
    faqLd(faqs.map((faq) => ({ question: faq.q, answer: faq.a }))),
    breadcrumbLd([
      { name: 'Home', url: '/' },
      { name: 'Help centre', url: '/help' },
    ]),
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(jsonLd)} />

      <div className="container max-w-4xl py-10">
        <div className="flex size-12 items-center justify-center rounded-full bg-primary-soft">
          <LifeBuoy className="size-6 text-primary" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-3xl font-bold">Help centre</h1>
        <p className="mt-2 text-muted-foreground">
          Everything about ordering, delivery and selling on {settings.site.name}.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {topics.map(({ icon: Icon, title, copy, href }) => (
            <Link
              key={href}
              href={href}
              className="flex gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/30 hover:bg-muted/40"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-medium">{title}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{copy}</p>
              </div>
            </Link>
          ))}
        </div>

        <h2 className="mt-12 font-display text-xl font-bold">Frequently asked</h2>
        <Accordion type="single" collapsible className="mt-3">
          {faqs.map((faq) => (
            <AccordionItem key={faq.q} value={faq.q}>
              <AccordionTrigger className="text-left">{faq.q}</AccordionTrigger>
              <AccordionContent>{faq.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <div className="mt-12 rounded-xl border bg-muted/40 p-6 text-center">
          <Mail className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 font-medium">Still stuck?</p>
          <p className="mt-1 text-sm text-muted-foreground">
            We answer support email within one business day.
          </p>
          {settings.site.contact_email && (
            <Button asChild className="mt-4">
              <a href={`mailto:${settings.site.contact_email}`}>
                <Mail className="size-4" /> {settings.site.contact_email}
              </a>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
