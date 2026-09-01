import { cn } from '@/lib/utils';

/**
 * The brand mark.
 *
 * A basket with three handles: one full arch and two partial ones rising into
 * it. That is the whole proposition drawn in one shape — several independent
 * shops, a single basket — and it is why the mark is not a generic shopping bag
 * icon borrowed from the icon set.
 *
 * Everything is drawn in `currentColor` with opacity for the secondary strokes,
 * so it inherits whatever it sits on and needs no dark-mode variant. Stroke
 * widths are tuned to stay legible at 16px in a browser tab.
 */
export function Logomark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      role="img"
      aria-hidden="true"
      className={cn('size-full', className)}
    >
      {/* The two outer handles sit behind, so the main arch reads first. */}
      <path
        d="M7.6 13.5v-1.9a3.4 3.4 0 0 1 3.4-3.4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M24.4 13.5v-1.9a3.4 3.4 0 0 0-3.4-3.4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M11.2 13.5V10a4.8 4.8 0 0 1 9.6 0v3.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Basket body. The notch at the top edge keeps the handles legible
          where they meet it, even at very small sizes. */}
      <path
        d="M4.9 13.5h22.2l-1.9 12.2a3.4 3.4 0 0 1-3.36 2.88H10.16A3.4 3.4 0 0 1 6.8 25.7L4.9 13.5Z"
        fill="currentColor"
      />

      {/* Two weave lines: enough to suggest a basket, few enough to survive
          being scaled to a favicon. */}
      <path
        d="M9.4 18.4h13.2M10.2 22.6h11.6"
        stroke="hsl(var(--primary-foreground))"
        strokeOpacity="0.32"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Mark plus name. `size` is the mark's edge; the wordmark scales with it.
 * Used in the header, the footer, the auth pages and the generated OG cards, so
 * every surface shows the same lockup rather than each rebuilding one.
 */
export function Logo({
  name,
  size = 'md',
  showName = true,
  className,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  showName?: boolean;
  className?: string;
}) {
  const mark = { sm: 'size-7', md: 'size-8', lg: 'size-11' }[size];
  const text = { sm: 'text-base', md: 'text-lg', lg: 'text-2xl' }[size];
  const pad = { sm: 'p-1.5', md: 'p-1.5', lg: 'p-2' }[size];

  return (
    <span className={cn('flex shrink-0 items-center gap-2', className)}>
      <span
        className={cn(
          'flex items-center justify-center rounded-xl bg-primary text-primary-foreground',
          'shadow-sm ring-1 ring-inset ring-white/10',
          mark,
          pad,
        )}
      >
        <Logomark />
      </span>
      {showName && (
        <span className={cn('font-display font-bold tracking-tight', text)}>{name}</span>
      )}
    </span>
  );
}
