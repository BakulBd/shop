import { cn } from '@/lib/utils';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { discountPercent } from '@/lib/utils';

interface PriceProps {
  amount: number;
  compareAt?: number | null;
  currency?: CurrencyConfig;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  showBadge?: boolean;
}

const sizeMap = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-xl',
  xl: 'text-3xl',
} as const;

/** The only component that renders a price. Keeps currency handling in one place. */
export function Price({
  amount,
  compareAt,
  currency,
  size = 'md',
  className,
  showBadge = true,
}: PriceProps) {
  const off = discountPercent(amount, compareAt);

  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <span className={cn('font-display font-semibold tabular-nums', sizeMap[size])}>
        {formatMoney(amount, currency)}
      </span>
      {off !== null && (
        <>
          <span className="text-sm text-muted-foreground line-through tabular-nums">
            {formatMoney(compareAt!, currency)}
          </span>
          {showBadge && (
            <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground dark:text-accent">
              −{off}%
            </span>
          )}
        </>
      )}
    </span>
  );
}
