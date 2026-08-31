import type { Metadata } from 'next';
import { BadgeCheck, LineChart, Store, Wallet } from 'lucide-react';

import { requireUser } from '@/lib/auth/session';
import { getMyApplication } from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { VendorApplicationForm } from '@/components/forms/vendor-application-form';
import type { ShopkeeperApplication } from '@/types/database';

export const metadata: Metadata = {
  title: 'Become a vendor',
  description: 'Apply to open your own shop on the marketplace.',
};

export default async function VendorApplyPage() {
  const session = await requireUser('/vendor/apply');
  const [application, settings] = await Promise.all([getMyApplication(), getSettings()]);

  const benefits = [
    { icon: Wallet, title: 'No listing fees', copy: 'Publish as many products as you like; you only pay when something sells.' },
    { icon: Store, title: 'Your own shop page', copy: 'A public storefront with your logo, banner, categories and coupons.' },
    { icon: LineChart, title: 'Real analytics', copy: 'Revenue, best sellers and stock warnings, computed server-side.' },
    { icon: BadgeCheck, title: 'Verified badge', copy: 'Every vendor is reviewed, so buyers trust what they see.' },
  ];

  return (
    <div className="container py-8">
      <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h1 className="font-display text-3xl font-bold">Sell on {settings.site.name}</h1>
          <p className="mt-3 text-muted-foreground">
            Reach shoppers already browsing the marketplace, using the same account you shop with.
            Apply once, get reviewed, then manage everything from your vendor dashboard.
          </p>

          <ul className="mt-8 space-y-5">
            {benefits.map(({ icon: Icon, title, copy }) => (
              <li key={title} className="flex gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{copy}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-8 rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">How review works</p>
            <ol className="mt-2 list-inside list-decimal space-y-1">
              <li>You submit this form.</li>
              <li>An administrator checks your details.</li>
              <li>On approval your role changes to vendor and your shop is created automatically.</li>
            </ol>
          </div>
        </div>

        <VendorApplicationForm
          application={(application as ShopkeeperApplication | null) ?? null}
          defaultEmail={session.profile?.email ?? ''}
          isOpen={settings.registration.vendor_open}
        />
      </div>
    </div>
  );
}
