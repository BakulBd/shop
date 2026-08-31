import Link from 'next/link';
import { ArrowUpRight, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  hint?: string;
  /** Percentage change against the previous period. */
  trend?: number | null;
  href?: string;
  tone?: 'default' | 'success' | 'warning' | 'destructive';
  className?: string;
}

const toneRing = {
  default: 'bg-primary-soft text-primary',
  success: 'bg-success/12 text-success',
  warning: 'bg-warning/15 text-warning',
  destructive: 'bg-destructive/12 text-destructive',
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  trend,
  href,
  tone = 'default',
  className,
}: StatCardProps) {
  const body = (
    <div
      className={cn(
        'relative flex h-full flex-col rounded-xl border bg-card p-4 transition-colors sm:p-5',
        href && 'hover:border-primary/30 hover:bg-muted/30',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {Icon && (
          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', toneRing[tone])}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
        )}
      </div>

      <p className="mt-2 font-display text-2xl font-bold tabular-nums">{value}</p>

      <div className="mt-1 flex items-center gap-2">
        {typeof trend === 'number' && Number.isFinite(trend) && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 text-xs font-medium tabular-nums',
              trend >= 0 ? 'text-success' : 'text-destructive',
            )}
          >
            {trend >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
            {Math.abs(trend).toFixed(1)}%
          </span>
        )}
        {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
      </div>

      {href && (
        <ArrowUpRight
          className="absolute bottom-4 right-4 size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden="true"
        />
      )}
    </div>
  );

  return href ? (
    <Link href={href} className="group block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}
