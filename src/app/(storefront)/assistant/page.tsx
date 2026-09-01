import Link from 'next/link';
import type { Metadata } from 'next';
import { Gift, ShieldCheck, Sparkles, Wallet } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { isAiConfigured } from '@/lib/ai/client';
import { ASSISTANT_DISCLOSURE } from '@/lib/ai/prompts';
import { formatMoney } from '@/lib/config/currency';
import { AssistantChat } from '@/components/ai/assistant-chat';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export const metadata: Metadata = {
  title: 'Shopping assistant',
  description:
    'Describe what you need in your own words and get real products, real prices and honest trade-offs.',
  alternates: { canonical: '/assistant' },
};

export default async function AssistantPage() {
  const [session, settings] = await Promise.all([getSession(), getSettings()]);
  const currency = settings.currency;

  if (!isAiConfigured()) {
    return (
      <div className="container max-w-2xl py-12">
        <EmptyState
          illustration="assistant"
          title="The assistant is not switched on"
          description="This deployment has no AI provider configured. An administrator can enable it by setting GEMINI_API_KEY — everything else on the marketplace works without it."
          action={{ label: 'Browse products instead', href: '/products' }}
          secondaryAction={{ label: 'Search the catalogue', href: '/products' }}
        />
      </div>
    );
  }

  const suggestions = [
    `Show me headphones under ${formatMoney(15000, currency)} with good battery life`,
    'I need a gift for someone who likes cooking',
    'Compare your two best-rated linen products',
    'What is on sale right now that is actually worth buying?',
  ];

  return (
    <div className="container max-w-6xl py-8">
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="flex min-h-[70dvh] flex-col rounded-xl border bg-card p-5 sm:p-6">
          <header className="mb-3 flex items-start justify-between gap-4 border-b pb-4">
            <div>
              <h1 className="font-display text-xl font-bold">Shopping assistant</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Describe what you need. It searches the real catalogue.
              </p>
            </div>
          </header>

          <AssistantChat
            endpoint="/api/assistant"
            placeholder="What are you looking for?"
            suggestions={suggestions}
            emptyTitle="What can I help you find?"
            emptyBody="Tell me your budget and what matters to you — battery life, materials, size, whatever it is — and I will search every shop on the marketplace and explain the trade-offs."
            disclosure={ASSISTANT_DISCLOSURE}
            className="flex-1"
          />
        </div>

        <aside className="space-y-4">
          <Card>
            <CardContent className="pt-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold">
                <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                What it can and cannot do
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                  Searches live products, prices and stock — never invented
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                  Compares options and explains the differences
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                  Sets a price alert if you ask
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden="true" />
                  Cannot place an order — you always confirm checkout yourself
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden="true" />
                  Cannot see anyone else&rsquo;s account, cart or orders
                </li>
              </ul>

              {session.user ? (
                <Button asChild size="sm" variant="outline" className="mt-4 w-full">
                  <Link href="/account/privacy">Assistant permissions</Link>
                </Button>
              ) : (
                <p className="mt-4 text-xs text-muted-foreground">
                  <Link href="/login?next=%2Fassistant" className="font-medium text-primary hover:underline">
                    Sign in
                  </Link>{' '}
                  to let it read your cart or set price alerts.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5">
              <h2 className="font-display text-sm font-semibold">Try it for</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {[
                  { icon: Gift, label: 'Gift finding', copy: 'Describe the person and a budget.' },
                  { icon: Wallet, label: 'Budget planning', copy: 'Ask what fits a spend across shops.' },
                  { icon: Sparkles, label: 'Alternatives', copy: '“Something like this but cheaper.”' },
                ].map(({ icon: Icon, label, copy }) => (
                  <li key={label} className="flex gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-medium">{label}</p>
                      <p className="text-xs text-muted-foreground">{copy}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <p className="px-1 text-xs text-muted-foreground">
            Conversations are not stored after you close this page. See the{' '}
            <Link href="/trust" className="font-medium text-foreground hover:underline">
              trust centre
            </Link>{' '}
            for how personalisation works.
          </p>
        </aside>
      </div>
    </div>
  );
}
