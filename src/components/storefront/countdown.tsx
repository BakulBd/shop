'use client';

import * as React from 'react';

/**
 * A countdown to a real deadline.
 *
 * The `endsAt` it receives is the campaign's actual `ends_at`, the same value
 * `effective_price()` compares against inside checkout. When this reaches zero
 * the price really has reverted — which is why it refreshes the route rather
 * than just freezing at 00:00:00 and leaving a stale price on screen.
 *
 * It is deliberately incapable of the usual trick: there is no duration prop
 * and no local seeding, so it cannot restart at four hours every time somebody
 * reloads the page. That pattern is a dark pattern, and since the UK Digital
 * Markets Act and the EU Omnibus Directive it is also unlawful.
 */
export function Countdown({
  endsAt,
  onExpire,
  className,
}: {
  endsAt: string;
  onExpire?: () => void;
  className?: string;
}) {
  const target = React.useMemo(() => new Date(endsAt).getTime(), [endsAt]);
  const [remaining, setRemaining] = React.useState<number | null>(null);

  React.useEffect(() => {
    const tick = () => {
      const left = target - Date.now();
      setRemaining(left);
      if (left <= 0) onExpire?.();
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [target, onExpire]);

  // Server and client would disagree on "now", so nothing is rendered until
  // the first tick. Suppressing hydration instead would show a wrong number.
  if (remaining === null) {
    return <span className={className} aria-hidden="true">--:--:--</span>;
  }

  if (remaining <= 0) {
    return <span className={className}>Ended</span>;
  }

  const total = Math.floor(remaining / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  const label = days > 0
    ? `${days} day${days === 1 ? '' : 's'} and ${hours} hours remaining`
    : `${hours} hours ${minutes} minutes remaining`;

  return (
    <span className={className}>
      {/* The live region announces on the minute, not every second: a screen
          reader reading a ticking clock aloud is unusable. */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {label}
      </span>
      <span aria-hidden="true" className="tabular-nums">
        {days > 0 && `${days}d `}
        {pad(hours)}:{pad(minutes)}:{pad(seconds)}
      </span>
    </span>
  );
}
