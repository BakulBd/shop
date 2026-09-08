import { Eye, Flame, Package, ShoppingCart, Sparkles, TrendingUp } from 'lucide-react';

import type { ProductSignals as Signals } from '@/lib/queries/merchandising';
import { Badge } from '@/components/ui/badge';

/**
 * The persuasion layer on a product page.
 *
 * Every line here is a measurement — see the header of migration 0033. The
 * component's job is only to decide which true things are worth saying, and to
 * say nothing when there is nothing true worth saying.
 *
 * That last part is the discipline. It is trivial to render "3 people are
 * viewing this" unconditionally and let the number be 0; the query returns null
 * below a threshold precisely so this file cannot.
 */
export function ProductSignalRow({ signals }: { signals: Signals | null }) {
  if (!signals) return null;

  const lines: { icon: typeof Eye; text: string; tone?: 'urgent' }[] = [];

  if (signals.low_stock && signals.stock !== null) {
    lines.push({
      icon: Package,
      // The real number, not a band. "Only a few left" is where fabrication starts.
      text: signals.stock === 1 ? 'Last one in stock' : `Only ${signals.stock} left in stock`,
      tone: 'urgent',
    });
  }

  if (signals.sold_24h >= 3) {
    lines.push({ icon: TrendingUp, text: `${signals.sold_24h} bought in the last 24 hours` });
  } else if (signals.sold_total >= 20) {
    lines.push({ icon: TrendingUp, text: `${signals.sold_total.toLocaleString()} sold` });
  }

  if (signals.viewing_now) {
    lines.push({ icon: Eye, text: `${signals.viewing_now} people viewing this hour` });
  }

  if (signals.in_carts) {
    lines.push({ icon: ShoppingCart, text: `In ${signals.in_carts} baskets right now` });
  }

  if (!lines.length && !signals.is_new) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
      {signals.is_new && (
        <Badge variant="secondary">
          <Sparkles className="size-3.5" aria-hidden="true" /> New arrival
        </Badge>
      )}

      {lines.map(({ icon: Icon, text, tone }) => (
        <span
          key={text}
          className={`flex items-center gap-1.5 ${
            tone === 'urgent' ? 'font-medium text-destructive' : 'text-muted-foreground'
          }`}
        >
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          {text}
        </span>
      ))}
    </div>
  );
}

/**
 * The flash-sale strip on a product page, when one is running.
 *
 * Separate from the row above because it carries a price, and a price needs the
 * countdown beside it — the discount is only true until `ends_at`.
 */
export function FlashSaleNotice({
  signals,
  children,
}: {
  signals: Signals | null;
  /** The countdown, passed in so this stays a Server Component. */
  children?: React.ReactNode;
}) {
  const sale = signals?.price.flash_sale;
  if (!sale) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Flame className="size-4 text-destructive" aria-hidden="true" />
        {sale.title}
        {sale.remaining !== null && sale.remaining <= 5 && (
          <span className="text-destructive">
            {sale.remaining === 0
              ? '· sold out at this price'
              : `· only ${sale.remaining} left at this price`}
          </span>
        )}
      </p>
      {children}
    </div>
  );
}
