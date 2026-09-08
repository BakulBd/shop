import { Info, TrendingDown } from 'lucide-react';

import type { PriceHistory } from '@/lib/queries/engagement';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';

/**
 * What this product has actually cost.
 *
 * The feature no large marketplace ships, which is why third-party price
 * trackers exist at all. Two reasons it is here:
 *
 *   It makes the discount checkable. Migration 0033 promised every
 *   merchandising signal is a measurement; this is where a shopper can verify
 *   that rather than take it on trust. A fabricated "was" price would be
 *   visibly absent from the line.
 *
 *   It is what the law asks for. The EU Omnibus Directive requires an announced
 *   reduction to be stated against the lowest price applied in the previous 30
 *   days — `lowest_30d` is exactly that figure, and `genuine_discount` is the
 *   only discount percentage on this site computed against it.
 *
 * Drawn as inline SVG rather than with a charting library: it is one series of
 * at most a few dozen points, and a 50 kB dependency to draw a line would cost
 * more than the feature.
 */
export function PriceHistoryChart({
  history,
  currency,
}: {
  history: PriceHistory | null;
  currency: CurrencyConfig;
}) {
  // Two points is not a history. Saying nothing is better than drawing a line
  // between the only two prices we have ever seen.
  if (!history || history.points.length < 3) return null;

  const prices = history.points.map((p) => Number(p.price));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;

  const width = 600;
  const height = 120;
  const pad = 8;

  const coords = history.points.map((point, index) => {
    const x = pad + (index / Math.max(history.points.length - 1, 1)) * (width - pad * 2);
    const y = height - pad - ((Number(point.price) - min) / span) * (height - pad * 2);
    return { x, y, point };
  });

  // A step line, not a smooth curve: a price holds until it changes, and
  // interpolating between two prices draws values that were never charged.
  const line = coords
    .map((c, i) => (i === 0 ? `M${c.x},${c.y}` : `H${c.x} V${c.y}`))
    .join(' ');
  const area = `${line} V${height - pad} H${coords[0].x} Z`;

  return (
    <section className="rounded-xl border bg-card p-4" aria-labelledby="price-history">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="price-history" className="flex items-center gap-2 font-display text-sm font-semibold">
            <TrendingDown className="size-4 text-primary" aria-hidden="true" />
            Price over the last {history.days} days
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {history.changes} price change{history.changes === 1 ? '' : 's'} recorded
            {history.tracking_since && ` since ${formatDate(history.tracking_since)}`}.
          </p>
        </div>

        {history.is_lowest_ever ? (
          <Badge variant="success">Lowest price we have recorded</Badge>
        ) : history.genuine_discount > 0 ? (
          <Badge variant="destructive">
            {history.genuine_discount}% below the 30-day low
          </Badge>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-3 h-28 w-full"
        role="img"
        aria-label={`Price ranged between ${formatMoney(min, currency)} and ${formatMoney(max, currency)} over ${history.days} days. It is ${formatMoney(history.current, currency)} now.`}
      >
        <defs>
          <linearGradient id="price-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" className="text-primary" stopColor="currentColor" stopOpacity="0.18" />
            <stop offset="100%" className="text-primary" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={area} fill="url(#price-fill)" />
        <path
          d={line}
          fill="none"
          className="stroke-primary"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* The 30-day low, marked, because it is the number that matters. */}
        {history.lowest_30d !== null && history.lowest_30d >= min && history.lowest_30d <= max && (
          <line
            x1={pad}
            x2={width - pad}
            y1={height - pad - ((history.lowest_30d - min) / span) * (height - pad * 2)}
            y2={height - pad - ((history.lowest_30d - min) / span) * (height - pad * 2)}
            className="stroke-muted-foreground"
            strokeWidth="1"
            strokeDasharray="4 4"
            strokeOpacity="0.6"
          />
        )}

        <circle
          cx={coords[coords.length - 1].x}
          cy={coords[coords.length - 1].y}
          r="4"
          className="fill-primary"
        />
      </svg>

      <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
        {[
          ['Lowest', history.lowest],
          ['Lowest in 30 days', history.lowest_30d],
          ['Highest', history.highest],
        ].map(([label, value]) => (
          <div key={label as string}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">
              {value === null ? '—' : formatMoney(value as number, currency)}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        Every price change on this marketplace is recorded, including flash sales. Any discount we
        advertise is measured against the lowest price actually charged in the previous 30 days —
        not against a higher figure invented for the comparison.
      </p>
    </section>
  );
}
