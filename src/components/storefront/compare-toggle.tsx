'use client';

import * as React from 'react';
import { Check, Scale } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import {
  COMPARE_EVENT, MAX_COMPARE, readCompare, toggleCompare, type CompareEntry,
} from '@/lib/compare';
import { Button } from '@/components/ui/button';

export function CompareToggle({
  product,
  className,
  variant = 'outline',
}: {
  product: CompareEntry;
  className?: string;
  variant?: 'outline' | 'ghost';
}) {
  const [inList, setInList] = React.useState(false);
  // The list lives in localStorage, so the first paint has to match the server
  // (nothing selected) and correct itself once mounted.
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const sync = () => setInList(readCompare().some((entry) => entry.id === product.id));
    sync();
    setReady(true);
    window.addEventListener(COMPARE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COMPARE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [product.id]);

  function onClick() {
    const result = toggleCompare(product);
    if (result.full) {
      toast.error(`You can compare ${MAX_COMPARE} products at a time`, {
        description: 'Remove one from the compare bar to add another.',
      });
      return;
    }
    setInList(result.inList);
  }

  return (
    <Button
      type="button"
      variant={variant}
      onClick={onClick}
      aria-pressed={ready ? inList : undefined}
      className={cn(inList && 'border-primary text-primary', className)}
    >
      {inList ? <Check className="size-4" /> : <Scale className="size-4" />}
      {inList ? 'In comparison' : 'Compare'}
    </Button>
  );
}
