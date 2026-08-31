import type { Metadata } from 'next';

import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';
import { formatDate } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: `What data ${siteConfig.name} collects, why, and who can see it.`,
  alternates: { canonical: '/legal/privacy' },
};

export const revalidate = 86400;

export default async function PrivacyPage() {
  const settings = await getSettings();
  const name = settings.site.name;

  const sections = [
    {
      title: 'What we collect',
      body: 'Your name, email address and (if you provide one) phone number and profile photo. Delivery addresses you save. What is in your cart and wishlist. Your orders, and the reviews you write. If you sell here, your business details and shop content.',
    },
    {
      title: 'What we do not collect',
      body: 'We never see or store your password — authentication is handled by Supabase Auth, which stores only a cryptographic hash. We do not store card numbers. Cash on delivery involves no card data at all, and when online payments are enabled the card details go directly to the payment provider.',
    },
    {
      title: 'Why we hold it',
      body: 'To create your account, show you your own cart and orders, let vendors fulfil what you bought, calculate delivery, prevent fraud and abuse, and send you order updates. We do not sell your personal data.',
    },
    {
      title: 'Who can see what',
      body: `Your addresses, cart, wishlist, orders and notifications are visible only to you. This is enforced with row-level security in the database rather than only in the website, so a bug in the interface cannot expose one customer’s data to another. When you place an order, the vendors involved see only what they need to deliver it: your name, phone number, delivery address and the items they are shipping. One vendor never sees another vendor’s items or your wider order total. Administrators can see order and account records for support and moderation; every privileged action they take is written to an audit log.`,
    },
    {
      title: 'Order history',
      body: 'Orders keep an immutable copy of the delivery address and product details as they were at the time of purchase. Editing your saved address later does not rewrite past orders — that is deliberate, both for your records and for the vendor’s.',
    },
    {
      title: 'Cookies',
      body: 'We use a session cookie to keep you signed in and to protect against cross-site request forgery, plus a small preference for your light or dark theme. No third-party advertising or tracking cookies are set.',
    },
    {
      title: 'Retention',
      body: 'Account data is kept while your account exists. Order records are kept longer, because tax and consumer-protection law requires it. You can ask us to delete your account; we will remove personal data that we are not legally required to keep.',
    },
    {
      title: 'Your rights',
      body: 'You can access and correct most of your data yourself from your account pages. To request a copy of everything we hold, or deletion, contact us. We respond within one month.',
    },
    {
      title: 'Security',
      body: 'Data is encrypted in transit. Authorization is enforced in the database, not just the application. Privileged operations run through server-side functions that re-check permissions independently, and administrative actions are audited. No system is perfect — if you find a vulnerability, please report it to us rather than disclosing it publicly.',
    },
  ];

  return (
    <div className="container max-w-3xl py-10">
      <h1 className="font-display text-3xl font-bold">Privacy policy</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Last updated {formatDate(new Date())} · Applies to {name}
      </p>

      <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
        <p className="font-medium">Template notice</p>
        <p className="mt-0.5 text-muted-foreground">
          This describes how the software actually behaves, which is a good starting point — but it
          is not legal advice. Have it reviewed against the privacy law that applies to you.
        </p>
      </div>

      <div className="mt-8 space-y-7">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="font-display text-lg font-semibold">{section.title}</h2>
            <p className="mt-2 text-muted-foreground">{section.body}</p>
          </section>
        ))}

        <section>
          <h2 className="font-display text-lg font-semibold">Contact</h2>
          <p className="mt-2 text-muted-foreground">
            Privacy questions or requests:{' '}
            {settings.site.contact_email ? (
              <a href={`mailto:${settings.site.contact_email}`} className="text-primary hover:underline">
                {settings.site.contact_email}
              </a>
            ) : (
              'contact us through the help centre.'
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
