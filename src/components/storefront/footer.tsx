import Link from 'next/link';
import { Mail, Phone, ShieldCheck, ShoppingBag, Truck, Undo2 } from 'lucide-react';

import { footerNav } from '@/lib/config/site';
import { getSettings } from '@/lib/config/settings';
import { Separator } from '@/components/ui/separator';

export async function SiteFooter() {
  const settings = await getSettings();
  const year = new Date().getFullYear();

  const promises = [
    { icon: Truck, title: 'Fast local delivery', copy: `Most orders arrive within ${settings.delivery.estimated_days} days.` },
    { icon: ShieldCheck, title: 'Verified vendors', copy: 'Every shop is reviewed before it can sell.' },
    { icon: Undo2, title: 'Straightforward returns', copy: 'Cancel free while an order is still being prepared.' },
  ];

  return (
    <footer className="mt-16 border-t bg-muted/30">
      <div className="container py-10">
        <div className="grid gap-6 sm:grid-cols-3">
          {promises.map(({ icon: Icon, title, copy }) => (
            <div key={title} className="flex gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Icon className="size-4" />
              </span>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-sm text-muted-foreground">{copy}</p>
              </div>
            </div>
          ))}
        </div>

        <Separator className="my-8" />

        <div className="grid gap-8 lg:grid-cols-[1.5fr_3fr]">
          <div>
            <Link href="/" className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ShoppingBag className="size-4" />
              </span>
              <span className="font-display text-lg font-bold">{settings.site.name}</span>
            </Link>
            <p className="mt-3 max-w-sm text-sm text-muted-foreground">{settings.site.tagline}</p>
            <div className="mt-4 space-y-1.5 text-sm">
              {settings.site.contact_email && (
                <a
                  href={`mailto:${settings.site.contact_email}`}
                  className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
                >
                  <Mail className="size-4" /> {settings.site.contact_email}
                </a>
              )}
              {settings.site.contact_phone && (
                <a
                  href={`tel:${settings.site.contact_phone.replace(/\s/g, '')}`}
                  className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
                >
                  <Phone className="size-4" /> {settings.site.contact_phone}
                </a>
              )}
            </div>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            {footerNav.map((group) => (
              <div key={group.title}>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.title}
                </h2>
                <ul className="mt-3 space-y-2">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <Separator className="my-8" />

        <div className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
          <p>
            © {year} {settings.site.name}. All rights reserved.
          </p>
          <p className="flex items-center gap-4">
            <Link href="/legal/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/legal/terms" className="hover:text-foreground">
              Terms
            </Link>
            <span>
              Prices in {settings.currency.code} ({settings.currency.symbol})
            </span>
          </p>
        </div>
      </div>
    </footer>
  );
}
