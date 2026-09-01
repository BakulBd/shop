import { cn } from '@/lib/utils';

/**
 * Decorative background layers.
 *
 * Three rules hold for everything here:
 *
 *   1. `currentColor` only. A pattern inherits the colour of whatever it sits
 *      inside, so there is no dark-mode variant to keep in sync and no hex
 *      value that can drift from the palette.
 *   2. Every id is namespaced and passed in. Two SVG `<defs>` sharing an id on
 *      one page is a real bug — the second silently renders the first's fill.
 *   3. `aria-hidden` and `pointer-events-none`. None of this is content, and
 *      none of it should ever intercept a click.
 */

interface PatternProps {
  /** Must be unique on the page; SVG ids are global. */
  id: string;
  className?: string;
  opacity?: number;
}

/** A fine dot grid. Quiet enough to sit under body text. */
export function DotGrid({ id, className, opacity = 0.4 }: PatternProps) {
  return (
    <svg
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 size-full', className)}
      style={{ opacity }}
    >
      <defs>
        <pattern id={id} width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1.5" fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * A woven diagonal lattice — the basket in the logo, enlarged. Used behind the
 * hero and on shop headers so the brand's one idea appears more than once.
 */
export function Weave({ id, className, opacity = 0.5 }: PatternProps) {
  return (
    <svg
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 size-full', className)}
      style={{ opacity }}
    >
      <defs>
        <pattern
          id={id}
          width="28"
          height="28"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <path
            d="M0 14h28M14 0v28"
            stroke="currentColor"
            strokeWidth="1"
            strokeOpacity="0.5"
            fill="none"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * Concentric contour rings, fading outward — a soft focal point behind a
 * headline or an empty state, without the banding a CSS radial-gradient shows
 * on wide screens.
 */
export function Contours({ id, className, opacity = 0.35 }: PatternProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      className={cn('pointer-events-none absolute inset-0 size-full', className)}
      style={{ opacity }}
    >
      <defs>
        <radialGradient id={`${id}-fade`}>
          <stop offset="45%" stopColor="currentColor" stopOpacity="0.85" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <mask id={`${id}-mask`}>
          <rect width="400" height="400" fill={`url(#${id}-fade)`} />
        </mask>
      </defs>
      <g mask={`url(#${id}-mask)`} fill="none" stroke="currentColor" strokeWidth="1">
        {[40, 72, 104, 136, 168, 200].map((r) => (
          <circle key={r} cx="200" cy="200" r={r} />
        ))}
      </g>
    </svg>
  );
}

/**
 * The blurred colour wash behind the hero.
 *
 * Three offset blobs rather than one CSS gradient: a gradient of this size
 * bands visibly on a wide display, and blurred shapes do not. Rendered as SVG
 * so the blur is resolution-independent and costs one paint rather than a
 * compositing layer per element.
 */
export function AuroraMesh({ id, className }: { id: string; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 400"
      preserveAspectRatio="xMidYMid slice"
      className={cn('pointer-events-none absolute inset-0 size-full', className)}
    >
      <defs>
        <filter id={`${id}-blur`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="70" />
        </filter>
      </defs>
      <g filter={`url(#${id}-blur)`}>
        <ellipse cx="120" cy="90" rx="220" ry="150" className="fill-primary/25" />
        <ellipse cx="680" cy="60" rx="200" ry="140" className="fill-accent/20" />
        <ellipse cx="440" cy="330" rx="260" ry="130" className="fill-primary/15" />
      </g>
    </svg>
  );
}

/**
 * A top-edge highlight, the way a physical surface catches light. One hairline
 * does more for perceived depth than a heavier shadow does.
 */
export function TopSheen({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 h-px',
        'bg-gradient-to-r from-transparent via-foreground/10 to-transparent',
        className,
      )}
    />
  );
}
