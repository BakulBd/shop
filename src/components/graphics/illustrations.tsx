import { cn } from '@/lib/utils';

/**
 * Spot illustrations for empty and error states.
 *
 * These replace the grey Lucide icon in a circle that every dead end used to
 * show. A dead end is where someone is most likely to leave, so it is worth
 * more than the smallest possible thing that fills the space.
 *
 * All of them are built from the same vocabulary — the basket silhouette, the
 * weave lines, a two-tone primary/accent palette — so eight different states
 * still read as one product. They are drawn with palette classes rather than
 * hex values, which means light and dark are handled by the same file.
 *
 * Every one is decorative: the surrounding `EmptyState` already says in words
 * what has happened, so these carry `aria-hidden` and add nothing for a screen
 * reader to announce twice.
 */

type IllustrationProps = { className?: string };

const wrap = 'size-full';

/** Shared frame so every illustration sits on the same optical baseline. */
function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 160 130"
      fill="none"
      aria-hidden="true"
      className={cn(wrap, className)}
    >
      {/* Ground shadow — grounds the object so it does not float. */}
      <ellipse cx="80" cy="118" rx="46" ry="6" className="fill-foreground/[0.06]" />
      {children}
    </svg>
  );
}

/** An open, empty basket. Cart, wishlist, saved-for-later. */
export function EmptyBasket({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <path
        d="M46 46V38a18 18 0 0 1 36 0v8"
        className="stroke-primary/40"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M34 46h92l-8 54a12 12 0 0 1-11.9 10.3H53.9A12 12 0 0 1 42 100L34 46Z"
        className="fill-primary/10 stroke-primary/50"
        strokeWidth="3"
      />
      <path
        d="M46 64h68M50 80h60M54 96h52"
        className="stroke-primary/25"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* One item, drifting out — the basket is empty, not broken. */}
      <circle cx="122" cy="28" r="9" className="fill-accent/25 stroke-accent/60" strokeWidth="2.5" />
    </Frame>
  );
}

/** A magnifier over an empty grid. Search with no results. */
export function NoResults({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <g className="stroke-muted-foreground/25" strokeWidth="2.5">
        {[
          [30, 34],
          [64, 34],
          [98, 34],
          [30, 68],
          [98, 68],
        ].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="26" height="26" rx="6" />
        ))}
      </g>
      <circle cx="77" cy="81" r="24" className="fill-background stroke-primary/60" strokeWidth="4" />
      <circle cx="77" cy="81" r="24" className="fill-primary/8" />
      <path
        d="m95 99 14 14"
        className="stroke-primary/60"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* The gap the search fell through. */}
      <path
        d="m69 73 16 16m0-16-16 16"
        className="stroke-accent/70"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </Frame>
  );
}

/** A parcel. Orders, returns, deliveries. */
export function EmptyParcel({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <path
        d="M80 24 130 44v52L80 116 30 96V44l50-20Z"
        className="fill-primary/10 stroke-primary/50"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M30 44l50 20 50-20M80 64v52"
        className="stroke-primary/40"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Tape, in the accent, so the parcel has one point of colour. */}
      <path d="M55 34 105 54" className="stroke-accent/60" strokeWidth="4" strokeLinecap="round" />
    </Frame>
  );
}

/** A speech bubble with a star. Reviews and replies. */
export function NoReviews({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <path
        d="M34 30h92a10 10 0 0 1 10 10v42a10 10 0 0 1-10 10H80l-22 18v-18H34a10 10 0 0 1-10-10V40a10 10 0 0 1 10-10Z"
        className="fill-primary/10 stroke-primary/50"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="m80 44 6.6 13.4L101 59.5l-10.5 10.2 2.5 14.4L80 77.3 66.9 84.1l2.5-14.4L59 59.5l14.4-2.1L80 44Z"
        className="fill-accent/25 stroke-accent/70"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </Frame>
  );
}

/** A shopfront with its shutter half open. Shops, vendors, applications. */
export function EmptyShop({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <path
        d="M28 46h104v62a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4V46Z"
        className="fill-primary/8 stroke-primary/50"
        strokeWidth="3"
      />
      {/* Awning — the one striped element, so it reads as a market stall. */}
      <path
        d="M22 46 32 24h96l10 22H22Z"
        className="fill-accent/20 stroke-accent/60"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M51 24 45 46M80 24v22M109 24l6 22"
        className="stroke-accent/50"
        strokeWidth="2.5"
      />
      <rect
        x="62"
        y="74"
        width="36"
        height="38"
        rx="3"
        className="fill-background stroke-primary/40"
        strokeWidth="3"
      />
    </Frame>
  );
}

/** A cloud with a broken link. Offline and connection failures. */
export function Offline({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <path
        d="M52 88a22 22 0 0 1-1.6-43.9 30 30 0 0 1 57.2 8.1A19 19 0 0 1 106 88H52Z"
        className="fill-muted-foreground/10 stroke-muted-foreground/40"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M62 100h14M84 100h14"
        className="stroke-accent/70"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="m70 26 20 20m0-20-20 20"
        className="stroke-muted-foreground/30"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </Frame>
  );
}

/** A tipped-over basket. Errors and unexpected failures. */
export function SomethingBroke({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <g transform="rotate(-14 80 76)">
        <path
          d="M38 52h84l-7.4 50a11 11 0 0 1-10.9 9.4H56.3A11 11 0 0 1 45.4 102L38 52Z"
          className="fill-destructive/8 stroke-destructive/45"
          strokeWidth="3"
        />
        <path
          d="M50 52v-7a16 16 0 0 1 32 0"
          className="stroke-destructive/35"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      {/* Spilled goods. */}
      <circle cx="122" cy="102" r="8" className="fill-accent/25 stroke-accent/60" strokeWidth="2.5" />
      <circle cx="138" cy="112" r="5" className="fill-primary/20 stroke-primary/50" strokeWidth="2" />
    </Frame>
  );
}

/** A padlock over a door. Forbidden, suspended, sign-in required. */
export function Restricted({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <rect
        x="44"
        y="20"
        width="72"
        height="92"
        rx="6"
        className="fill-primary/8 stroke-primary/45"
        strokeWidth="3"
      />
      <path
        d="M68 60v-9a12 12 0 0 1 24 0v9"
        className="stroke-accent/70"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect
        x="60"
        y="60"
        width="40"
        height="32"
        rx="6"
        className="fill-accent/20 stroke-accent/70"
        strokeWidth="3"
      />
      <circle cx="80" cy="75" r="4" className="fill-accent/80" />
    </Frame>
  );
}

/** A sparkle cluster. The assistant, when it is switched off or idle. */
export function Assistant({ className }: IllustrationProps) {
  return (
    <Frame className={className}>
      <path
        d="m80 28 8.4 20.6L109 57l-20.6 8.4L80 86l-8.4-20.6L51 57l20.6-8.4L80 28Z"
        className="fill-primary/12 stroke-primary/55"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="m121 74 4 9.8 9.8 4-9.8 4-4 9.8-4-9.8-9.8-4 9.8-4 4-9.8Z"
        className="fill-accent/20 stroke-accent/65"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="m38 84 3 7.4 7.4 3-7.4 3-3 7.4-3-7.4-7.4-3 7.4-3 3-7.4Z"
        className="fill-accent/15 stroke-accent/50"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Frame>
  );
}

/** Named lookup, so a Server Component can choose one by string. */
export const ILLUSTRATIONS = {
  basket: EmptyBasket,
  search: NoResults,
  parcel: EmptyParcel,
  reviews: NoReviews,
  shop: EmptyShop,
  offline: Offline,
  error: SomethingBroke,
  restricted: Restricted,
  assistant: Assistant,
} as const;

export type IllustrationName = keyof typeof ILLUSTRATIONS;
