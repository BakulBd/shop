'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Heart, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { toggleWishlist } from '@/lib/actions/cart';

export function WishlistButton({
  productId,
  initialSaved,
  className,
  withLabel = false,
}: {
  productId: string;
  initialSaved: boolean;
  className?: string;
  withLabel?: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = React.useState(initialSaved);
  const [pending, setPending] = React.useState(false);

  async function handleClick(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;

    // Optimistic: reverted below if the server disagrees.
    const next = !saved;
    setSaved(next);
    setPending(true);

    try {
      const result = await toggleWishlist(productId);
      if (!result.ok) {
        setSaved(!next);
        if (/sign in/i.test(result.error)) {
          toast.error('Sign in to save items', {
            action: { label: 'Sign in', onClick: () => router.push('/login?next=/wishlist') },
          });
        } else {
          toast.error(result.error);
        }
      } else {
        setSaved(result.data.saved);
      }
    } catch {
      setSaved(!next);
      toast.error('Could not update your wishlist.');
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
      className={cn(
        'relative z-10 inline-flex items-center gap-2 rounded-full border bg-card/90 p-2 shadow-xs backdrop-blur',
        'transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        withLabel && 'px-3 py-2 text-sm font-medium',
        className,
      )}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Heart className={cn('size-4 transition-colors', saved && 'fill-destructive text-destructive')} />
      )}
      {withLabel && <span>{saved ? 'Saved' : 'Save'}</span>}
    </button>
  );
}
