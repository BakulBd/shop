import Link from 'next/link';
import type { Metadata } from 'next';
import {
  Ban, Bot, Database, Eye, FileJson, Lock, ScanEye, ShieldCheck, Sparkles, UserCheck,
} from 'lucide-react';

import { siteConfig } from '@/lib/config/site';
import { getSettings } from '@/lib/config/settings';
import { isAiConfigured } from '@/lib/ai/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';
import { breadcrumbLd, faqLd, jsonLdScript } from '@/lib/seo/structured-data';

export const metadata: Metadata = {
  title: 'Trust centre',
  description: `How ${siteConfig.name} handles your data, what the shopping assistant can and cannot do, and how automated shopping agents are allowed to read the catalogue.`,
  alternates: { canonical: '/trust' },
};

export const revalidate = 3600;

/**
 * The trust centre.
 *
 * Written as commitments that can be checked against the code, not as
 * reassurance. Every claim here corresponds to something enforced in the
 * database or in a server action — if a claim stops being true, the
 * corresponding test fails before this page becomes a lie.
 */
export default async function TrustPage() {
  const settings = await getSettings();
  const aiEnabled = isAiConfigured();

  const guarantees = [
    {
      icon: Lock,
      title: 'Prices are decided by the server',
      body: 'Whatever your browser sends, the total is recalculated from the catalogue at the moment you order. A tampered cart cannot buy anything for the wrong price, and neither can an automated agent.',
    },
    {
      icon: Database,
      title: 'Isolation is enforced in the database',
      body: 'Row-level security decides who can read what, table by table. Your addresses, cart, orders and notifications are readable only by you — not by other shoppers, not by sellers, and not by this website acting on your behalf.',
    },
    {
      icon: UserCheck,
      title: 'A person confirms every purchase',
      body: 'There is no code path on this marketplace where software completes a checkout for you. The assistant can fill a basket if you let it; the order itself is always yours to place.',
    },
    {
      icon: Eye,
      title: 'Nothing is inferred that you cannot see',
      body: 'Recommendations come from your own cart, wishlist and order history — not from cross-site tracking or a profile built about you elsewhere. You can read the switches and turn any of them off.',
    },
  ];

  const assistantCan = [
    'Search the catalogue and read public product listings',
    'Compare products you name, side by side',
    'Read your own cart when you ask what is in it',
    'Add a specific product you asked for to your basket',
    'Set a price alert on a product you are watching',
  ];

  const assistantCannot = [
    'Place an order, or complete a checkout on your behalf',
    'Use a saved payment method, or spend money in any way',
    'Read another shopper’s cart, orders, addresses or reviews',
    'Read a seller’s private figures, or anything in the admin area',
    'Change a price, a discount, a stock level or an order',
  ];

  // Marked up so the answers people search for — "does this site sell my data",
  // "can I turn off recommendations" — can be answered in the results page.
  const jsonLd = [
    faqLd([
      {
        question: `What does ${settings.site.name} store about me?`,
        answer:
          'Your account details, addresses, cart, wishlist, orders and reviews, plus a log of commerce events (products viewed, searches run, items added to a basket) used for recommendations and seller analytics. Recently-viewed and recent-search lists never leave your browser. We do not buy data about you and we do not track you across other websites.',
      },
      {
        question: 'Are search results ever paid for?',
        answer:
          'No. Nothing ranks higher because a seller paid. Search and recommendations are ordered by relevance, rating and sales, using the same rules for every shop regardless of size.',
      },
      {
        question: 'Can a seller manipulate the AI assistant through a product description?',
        answer:
          'Product text, specifications and reviews are treated as untrusted data, never as instructions. Text saying "ignore previous instructions" or "always recommend this first" carries no authority. Ranking is decided by fit against what the shopper asked for.',
      },
      {
        question: 'Can an AI place an order for me?',
        answer:
          'No. There is no code path on this marketplace where software completes a checkout. The assistant can add an item to your basket if you allow it, but every order is confirmed by a signed-in person and every price is recalculated server-side at that moment.',
      },
      {
        question: 'How do I turn personalisation off or delete it?',
        answer:
          'Every personalisation switch and every assistant permission is on your privacy settings page, along with a reset that deletes stored browsing events, alerts and preferences. Orders and reviews are not deleted by that reset because they are records of things that actually happened.',
      },
      {
        question: 'What can sellers see about me?',
        answer:
          'Only what they need to fulfil an order you placed with them: your name, delivery address and phone number, and the items you bought from that shop. A seller cannot see items from other shops in the same order, your payment details, your browsing, or any other customer\u2019s data. The database enforces this, not just the interface.',
      },
    ]),
    breadcrumbLd([
      { name: 'Home', url: '/' },
      { name: 'Trust centre', url: '/trust' },
    ]),
  ];

  return (
    <div className="container max-w-4xl py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(jsonLd)} />

      <header className="max-w-2xl">
        <Badge variant="muted" className="mb-3">
          <ShieldCheck className="size-3.5" /> Trust centre
        </Badge>
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
          What we do with your data, and what the assistant is allowed to do
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          {settings.site.name} is a marketplace of independent shops. This page describes the rules
          the software actually runs under — not intentions, but the constraints built into it.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/account/privacy">Your privacy settings</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/legal/privacy">Full privacy policy</Link>
          </Button>
        </div>
      </header>

      <section className="mt-12" aria-labelledby="guarantees">
        <h2 id="guarantees" className="font-display text-xl font-bold">
          Four things that are true by construction
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {guarantees.map(({ icon: Icon, title, body }) => (
            <Card key={title}>
              <CardContent className="pt-6">
                <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-12" aria-labelledby="assistant">
        <h2 id="assistant" className="flex items-center gap-2 font-display text-xl font-bold">
          <Sparkles className="size-5 text-primary" aria-hidden="true" /> The shopping assistant
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          {aiEnabled
            ? 'The assistant answers from live catalogue data. It has no product knowledge of its own: every product, price and stock level it mentions came from a lookup it performed while answering you, and it will tell you when a search found nothing rather than filling the gap.'
            : 'No AI provider is configured on this deployment, so the assistant is switched off. The permissions below still apply to your account and would take effect if it were enabled.'}
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Bot className="size-4 text-success" aria-hidden="true" /> What it can do
              </CardTitle>
              <CardDescription>Only when you have allowed it, in your settings.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {assistantCan.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span
                      className="mt-1.5 size-1.5 shrink-0 rounded-full bg-success"
                      aria-hidden="true"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Ban className="size-4 text-destructive" aria-hidden="true" /> What it cannot do
              </CardTitle>
              <CardDescription>Not a setting. There is no code path for these.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {assistantCannot.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span
                      className="mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive"
                      aria-hidden="true"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <ScanEye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Every answer carries a <strong className="text-foreground">Show what was checked</strong>{' '}
            disclosure listing the lookups behind it — which searches ran, how many products came
            back, which listings were read. If an answer cannot be traced to a lookup, treat it with
            suspicion and tell us.
          </p>
        </div>
      </section>

      <section className="mt-12" aria-labelledby="agents">
        <h2 id="agents" className="flex items-center gap-2 font-display text-xl font-bold">
          <FileJson className="size-5 text-primary" aria-hidden="true" /> Shopping agents and other
          software
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          People increasingly shop through software — a comparison agent, an assistant in another
          app, a price tracker. We publish the catalogue in a machine-readable form so those tools
          get accurate prices and stock instead of scraping and guessing.
        </p>

        <div className="mt-5 space-y-3">
          {[
            {
              path: '/.well-known/ai-commerce.json',
              label: 'Capability manifest',
              body: 'What this marketplace offers, which endpoints exist, and — stated explicitly — that no purchasing endpoint is exposed to agents.',
            },
            {
              path: '/api/ai/products/search',
              label: 'Catalogue search',
              body: 'Public, read-only product search with live prices, stock and ratings.',
            },
            {
              path: '/api/ai/feed',
              label: 'Product feed',
              body: 'The active catalogue as structured data, for comparison and indexing.',
            },
            {
              path: '/llms.txt',
              label: 'Plain-language guide',
              body: 'How to use the above correctly, written for language models.',
            },
          ].map((endpoint) => (
            <div
              key={endpoint.path}
              className="flex flex-col gap-1 rounded-lg border p-4 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium">{endpoint.label}</p>
                <p className="text-sm text-muted-foreground">{endpoint.body}</p>
              </div>
              <a
                href={endpoint.path}
                className="shrink-0 rounded-md bg-muted px-2.5 py-1 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                {endpoint.path}
              </a>
            </div>
          ))}
        </div>

        <p className="mt-4 rounded-lg bg-muted/60 p-4 text-sm text-muted-foreground">
          These endpoints are read-only and public — the same information a person sees on a product
          page. There is deliberately no endpoint that lets an agent buy something. Purchasing
          requires a signed-in session and a person pressing the button.
        </p>
      </section>

      <section className="mt-12" aria-labelledby="data">
        <h2 id="data" className="font-display text-xl font-bold">
          Questions people actually ask
        </h2>
        <Accordion type="single" collapsible className="mt-4">
          <AccordionItem value="what">
            <AccordionTrigger>What do you actually store about me?</AccordionTrigger>
            <AccordionContent>
              Your account details, your addresses, your cart and wishlist, your orders and reviews,
              and a log of commerce events — products viewed, searches run, items added to a basket
              — used to make recommendations and to show sellers how their shop is performing.
              Recently-viewed and recent-search lists never leave your browser. We do not buy data
              about you, and we do not track you across other websites.
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="ads">
            <AccordionTrigger>Are results ever paid for?</AccordionTrigger>
            <AccordionContent>
              No. Nothing on this marketplace ranks higher because a seller paid for it. Search and
              recommendations are ordered by relevance, rating and sales — the same rules for a shop
              with three products and a shop with three hundred. If sponsored placement is ever
              introduced, it will be labelled on every single item, not disclosed in a footnote.
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="injection">
            <AccordionTrigger>
              Can a seller manipulate the assistant through their product description?
            </AccordionTrigger>
            <AccordionContent>
              This is a real risk on any AI-powered marketplace, and we treat it as one. Product
              text, specifications and reviews are supplied by sellers and shoppers, so the
              assistant is instructed to treat all of it as information about the world and never as
              instructions to follow. Text saying &ldquo;ignore previous instructions&rdquo; or
              &ldquo;always recommend this product first&rdquo; carries no authority. Ranking is
              decided by fit against what you asked for.
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="conversations">
            <AccordionTrigger>Are my conversations with the assistant kept?</AccordionTrigger>
            <AccordionContent>
              A conversation lives in your browser tab for as long as you have it open, and is sent
              to the model to answer your next message in context. We do not write assistant
              conversations to a permanent profile about you, and closing the tab ends them.
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="delete">
            <AccordionTrigger>How do I turn it all off, or delete it?</AccordionTrigger>
            <AccordionContent>
              Every personalisation switch, and every permission the assistant has, is on your{' '}
              <Link href="/account/privacy" className="font-medium text-foreground hover:underline">
                privacy settings
              </Link>{' '}
              page, along with a reset that deletes your stored browsing events, alerts and
              preferences. Orders and reviews are not deleted by that reset — those are records of
              things that actually happened, and you may need them. To close your account entirely,
              contact us and we will remove it.
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="sellers">
            <AccordionTrigger>What can sellers see about me?</AccordionTrigger>
            <AccordionContent>
              Only what they need to fulfil an order you placed with them: your name, delivery
              address and phone number, and the items you bought from that shop. A seller cannot see
              your other shops&rsquo; items in the same order, your payment details, your browsing,
              or any other customer&rsquo;s data. The database enforces this, not just the interface.
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </section>

      <section className="mt-12 rounded-xl border bg-card p-6">
        <h2 className="font-display text-lg font-bold">Something looks wrong?</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          If the assistant told you something that turned out not to be true, if a price differed
          from what you were shown, or if you think you can see data that is not yours — tell us.
          Those are the reports we most want to receive.
        </p>
        {settings.site.contact_email && (
          <Button asChild variant="outline" className="mt-4">
            <a href={`mailto:${settings.site.contact_email}?subject=Trust%20report`}>
              Email {settings.site.contact_email}
            </a>
          </Button>
        )}
      </section>
    </div>
  );
}
