import { Star } from 'lucide-react';

import { cn } from '@/lib/utils';

interface RatingProps {
  value: number;
  count?: number;
  size?: 'sm' | 'md' | 'lg';
  showValue?: boolean;
  className?: string;
}

const sizes = { sm: 'size-3', md: 'size-4', lg: 'size-5' } as const;

export function Rating({ value, count, size = 'sm', showValue = false, className }: RatingProps) {
  const rounded = Math.round(value * 2) / 2;

  return (
    <div
      className={cn('inline-flex items-center gap-1.5', className)}
      aria-label={`Rated ${value.toFixed(1)} out of 5${count ? ` from ${count} reviews` : ''}`}
    >
      <span className="flex" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => {
          const filled = rounded >= i;
          const half = !filled && rounded >= i - 0.5;
          return (
            <span key={i} className="relative">
              <Star className={cn(sizes[size], 'text-muted-foreground/30')} fill="currentColor" />
              {(filled || half) && (
                <span
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: half ? '50%' : '100%' }}
                >
                  <Star className={cn(sizes[size], 'text-accent')} fill="currentColor" />
                </span>
              )}
            </span>
          );
        })}
      </span>
      {showValue && value > 0 && (
        <span className="text-xs font-medium tabular-nums">{value.toFixed(1)}</span>
      )}
      {count !== undefined && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {count > 0 ? `(${count})` : 'No reviews'}
        </span>
      )}
    </div>
  );
}
