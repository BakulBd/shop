import type { Metadata } from 'next';

import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';
import { formatDate } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Terms of service',
  description: `The terms that apply when you use ${siteConfig.name}.`,
  alternates: { canonical: '/legal/terms' },
};

export const revalidate = 86400;

export default async function TermsPage() {
  const settings = await getSettings();
  const name = settings.site.name;

  const sections = [
    {
      title: '1. What this marketplace is',
      body: `${name} is a marketplace. Products are listed, priced and dispatched by independent vendors, each operating their own shop. When you buy something, your contract for those goods is with the vendor. We provide the platform, the checkout, the payment flow and the dispute process.`,
    },
    {
      title: '2. Your account',
      body: 'You need an account to place an order, save items or sell. Keep your password to yourself and tell us promptly if you think someone else has access. One person, one account. We may suspend an account that is used to abuse the platform, other customers or vendors.',
    },
    {
      title: '3. Orders and prices',
      body: 'A price is confirmed at the moment your order is created, from the vendor’s current catalogue price — not from anything your browser sends. If an item sells out between adding it to your basket and checking out, the order is refused rather than partially filled. Delivery fees and discounts are calculated by us at checkout and shown before you confirm.',
    },
    {
      title: '4. Payment',
      body: 'Cash on delivery is currently the available payment method: you pay the courier on receipt. We never store card details. When online payment methods are enabled, they are handled by a payment provider and card data never reaches our servers.',
    },
    {
      title: '5. Cancellations and returns',
      body: `You may cancel free of charge while your order is ${settings.orders.cancel_window_statuses.join(' or ')}. After that the vendor has begun preparing your goods and cancellation moves to a manual process. Returns and refunds follow the vendor’s stated policy and applicable consumer law.`,
    },
    {
      title: '6. Selling here',
      body: 'Vendors are reviewed before their shop goes live. As a vendor you are responsible for the accuracy of your listings, your stock levels, dispatching on time, and complying with the law that applies to what you sell. You may not list counterfeit, unsafe, stolen or prohibited goods. We may suspend a shop that breaches these terms, and existing orders must still be fulfilled.',
    },
    {
      title: '7. Reviews and content',
      body: 'Only customers whose order has been delivered may review a product. Reviews must be your own honest experience. We remove content that is abusive, defamatory, off-topic or written to manipulate ratings. Vendors may reply publicly to a review but cannot edit or delete it.',
    },
    {
      title: '8. Acceptable use',
      body: 'Do not attempt to access data that is not yours, probe or disrupt the service, scrape it at scale, or interfere with other people’s use of it. Automated access outside published interfaces is not permitted.',
    },
    {
      title: '9. Liability',
      body: 'We provide the platform as it is. We are not liable for the quality, safety or legality of goods listed by vendors, though we act on reports and remove listings that breach these terms. Nothing here limits liability that cannot be limited by law.',
    },
    {
      title: '10. Changes',
      body: 'We may update these terms. Material changes will be announced on the site. Continuing to use the marketplace after a change means you accept the updated terms.',
    },
  ];

  return (
    <div className="container max-w-3xl py-10">
      <h1 className="font-display text-3xl font-bold">Terms of service</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Last updated {formatDate(new Date())} · Applies to {name}
      </p>

      <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
        <p className="font-medium">Template notice</p>
        <p className="mt-0.5 text-muted-foreground">
          This is a sensible starting point, not legal advice. Have a lawyer review it against the
          law where you operate before you launch.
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
          <h2 className="font-display text-lg font-semibold">11. Contact</h2>
          <p className="mt-2 text-muted-foreground">
            Questions about these terms:{' '}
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
