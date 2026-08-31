import Link from 'next/link';
import { ArrowLeft, ShieldCheck, ShoppingBag, Store, Truck } from 'lucide-react';

import { getSettings } from '@/lib/config/settings';
import { ThemeToggle } from '@/components/shared/theme-toggle';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();

  const points = [
    { icon: ShoppingBag, title: 'One basket, many shops', copy: 'Buy from several independent sellers and check out once.' },
    { icon: ShieldCheck, title: 'Verified sellers only', copy: 'Every shop is reviewed by our team before it can list.' },
    { icon: Truck, title: 'Track every order', copy: 'Each shop updates its own progress; you see one timeline.' },
  ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* Form side */}
      <div className="flex flex-col">
        <header className="flex items-center justify-between p-4 sm:p-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            Back to {settings.site.name}
          </Link>
          <ThemeToggle />
        </header>

        <main id="main" className="flex flex-1 items-center justify-center px-4 pb-12 sm:px-6">
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>

      {/* Brand side — hidden on mobile, where it would only push the form down. */}
      <aside className="relative hidden overflow-hidden border-l bg-primary lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 size-96 rounded-full bg-accent/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -left-24 size-96 rounded-full bg-background/10 blur-3xl"
        />

        <div className="relative p-12">
          <div className="flex items-center gap-2 text-primary-foreground">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary-foreground/15">
              <Store className="size-4" />
            </span>
            <span className="font-display text-lg font-bold">{settings.site.name}</span>
          </div>

          <h2 className="mt-12 max-w-md text-balance font-display text-3xl font-bold leading-tight text-primary-foreground">
            {settings.site.tagline}
          </h2>

          <ul className="mt-10 space-y-5">
            {points.map(({ icon: Icon, title, copy }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-foreground/12 text-primary-foreground">
                  <Icon className="size-4" />
                </span>
                <div>
                  <p className="font-medium text-primary-foreground">{title}</p>
                  <p className="mt-0.5 max-w-xs text-sm text-primary-foreground/70">{copy}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative p-12 text-sm text-primary-foreground/60">
          One account works everywhere — shop, sell, or manage the platform. Your role decides what
          you see after you sign in.
        </p>
      </aside>
    </div>
  );
}
