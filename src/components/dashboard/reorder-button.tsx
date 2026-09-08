'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import { reorder } from '@/lib/actions/engagement';

import { Button } from '@/components/ui/button';

const REASON: Record<string, (name: string, was?: number, now?: number) => string> = {
  no_longer_sold: (name) => `${name} is no longer sold`,
  unavailable: (name) => `${name} is out of stock`,
  price_up: (name, was, now) => `${name} is now ${now} (was ${was})`,
  price_down: (name, was, now) => `${name} is now ${now} — cheaper than ${was}`,
};

/**
 * Buying the same thing again.
 *
 * What it could *not* do is reported rather than silently dropped: an item that
 * has been withdrawn or has changed price is exactly what somebody needs
 * telling about before they check out again.
 */
export function ReorderButton({
  orderId,
  label = 'Buy these again',
  variant = 'outline',
}: {
  orderId: string;
  label?: string;
  variant?: 'default' | 'outline';
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function run() {
    setPending(true);
    const result = await reorder(orderId);
    setPending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const notes = result.data.issues
      .slice(0, 3)
      .map((issue) => REASON[issue.reason]?.(issue.name, issue.was, issue.now) ?? issue.name);

    toast.success(result.message ?? 'Added to your cart', {
      description: notes.length ? notes.join(' · ') : undefined,
      action: { label: 'View cart', onClick: () => router.push('/cart') },
    });
    router.refresh();
  }

  return (
    <Button variant={variant} size="sm" onClick={() => void run()} disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
      {label}
    </Button>
  );
}
