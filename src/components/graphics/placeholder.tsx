import { cn } from '@/lib/utils';

/**
 * Generated artwork for anything without a photograph.
 *
 * A real catalogue always has listings with no image — a vendor who has not
 * uploaded one yet, a variant that reuses the parent's photo, a product removed
 * from storage. Every one of those used to render the same grey camera icon, so
 * a grid of them looked like a broken page rather than a catalogue in progress.
 *
 * Two decisions make this work:
 *
 *   **Deterministic.** The composition is chosen by hashing the item's own
 *   seed, so a product looks identical on the listing, the cart and the order
 *   page, and two products never look the same by accident. Nothing is random,
 *   so the server and the client render the same thing and hydration is quiet.
 *
 *   **On-palette.** Composition varies; colour does not. Everything is drawn in
 *   `primary` and `accent` at low opacity, so a wall of placeholders still reads
 *   as this marketplace rather than as a random pattern generator.
 */

/** FNV-1a. Small, stable across runtimes, and good enough to spread ids. */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Six compositions, all built from the same circle/arc/bar vocabulary. */
function composition(variant: number, rotation: number) {
  const groups = [
    // Stacked arcs — goods in a basket.
    <g key="a">
      <circle cx="50" cy="62" r="26" className="fill-primary/15" />
      <circle cx="50" cy="62" r="16" className="fill-primary/20" />
      <path d="M24 62a26 26 0 0 1 52 0" className="stroke-accent/40" strokeWidth="3" fill="none" />
    </g>,
    // Offset squares — a grid of shops.
    <g key="b">
      <rect x="20" y="20" width="34" height="34" rx="8" className="fill-primary/18" />
      <rect x="48" y="48" width="34" height="34" rx="8" className="fill-accent/22" />
    </g>,
    // Concentric rings.
    <g key="c" className="stroke-primary/25" fill="none" strokeWidth="3">
      <circle cx="50" cy="50" r="12" />
      <circle cx="50" cy="50" r="22" />
      <circle cx="50" cy="50" r="32" className="stroke-accent/25" />
    </g>,
    // Diagonal bars — the weave.
    <g key="d">
      <rect x="10" y="30" width="80" height="9" rx="4.5" className="fill-primary/18" />
      <rect x="10" y="46" width="80" height="9" rx="4.5" className="fill-accent/20" />
      <rect x="10" y="62" width="80" height="9" rx="4.5" className="fill-primary/12" />
    </g>,
    // A quartered circle.
    <g key="e">
      <path d="M50 18a32 32 0 0 1 32 32H50V18Z" className="fill-primary/20" />
      <path d="M50 50h32a32 32 0 0 1-32 32V50Z" className="fill-accent/18" />
      <path d="M50 50V82A32 32 0 0 1 18 50h32Z" className="fill-primary/12" />
    </g>,
    // Overlapping lozenges.
    <g key="f">
      <ellipse cx="40" cy="50" rx="18" ry="30" className="fill-primary/16" />
      <ellipse cx="60" cy="50" rx="18" ry="30" className="fill-accent/18" />
    </g>,
  ];

  return (
    <g transform={`rotate(${rotation} 50 50)`}>{groups[variant % groups.length]}</g>
  );
}

export function GeneratedArt({
  seed,
  className,
}: {
  /** Anything stable and unique — a product id, a slug, a category name. */
  seed: string;
  className?: string;
}) {
  const h = hash(seed || 'bazario');
  const variant = h % 6;
  // Four rotations rather than 360, so the result still looks composed.
  const rotation = [0, 45, 90, 135][(h >> 3) % 4];

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={cn('size-full bg-muted', className)}
    >
      {composition(variant, rotation)}
    </svg>
  );
}

/**
 * Drop-in replacement for a missing product image. Sized by its container, so
 * it works in a card, a cart row and an order line without special-casing.
 */
export function ProductImageFallback({
  seed,
  label,
  className,
}: {
  seed: string;
  /** Shown faintly, so a placeholder still tells you what it stands for. */
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn('relative flex size-full items-center justify-center', className)}>
      <GeneratedArt seed={seed} />
      {label && (
        <span className="absolute inset-x-0 bottom-0 truncate px-2 pb-1.5 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
          {label}
        </span>
      )}
    </span>
  );
}
