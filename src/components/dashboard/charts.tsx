'use client';

import * as React from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

import { formatMoneyCompact, formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { EmptyState } from '@/components/ui/empty-state';
import { LineChart as LineChartIcon } from 'lucide-react';

/**
 * Chart palette.
 *
 * Series colours are read from the design tokens, so charts stay legible in
 * both themes without a second palette to maintain.
 */
const SERIES = [
  'hsl(var(--primary))',
  'hsl(var(--accent))',
  'hsl(var(--success))',
  'hsl(var(--warning))',
  'hsl(var(--muted-foreground))',
];

const axisProps = {
  stroke: 'hsl(var(--muted-foreground))',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;

function ChartTooltip({
  active,
  payload,
  label,
  currency,
  valueLabel,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
  currency?: CurrencyConfig;
  valueLabel?: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-pop">
      {label && <p className="mb-1 font-medium">{label}</p>}
      {payload.map((entry) => (
        <p key={entry.name} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: entry.color }} aria-hidden="true" />
          <span className="text-muted-foreground">{valueLabel ?? entry.name}</span>
          <span className="ml-auto font-medium tabular-nums">
            {currency ? formatMoney(entry.value, currency) : entry.value.toLocaleString()}
          </span>
        </p>
      ))}
    </div>
  );
}

export function RevenueChart({
  data,
  currency,
  height = 260,
}: {
  data: { bucket: string; revenue: number; orders: number }[];
  currency: CurrencyConfig;
  height?: number;
}) {
  if (!data.length || data.every((d) => Number(d.revenue) === 0)) {
    return (
      <EmptyState
        compact
        icon={LineChartIcon}
        title="No revenue in this period"
        description="Once orders start coming in, the trend will be plotted here."
      />
    );
  }

  const rows = data.map((d) => ({
    ...d,
    revenue: Number(d.revenue),
    orders: Number(d.orders),
    label: formatDate(d.bucket, { day: 'numeric', month: 'short', year: undefined }),
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.28} />
            <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis dataKey="label" {...axisProps} minTickGap={24} />
        <YAxis
          {...axisProps}
          width={56}
          tickFormatter={(v: number) => formatMoneyCompact(v, currency)}
        />
        <Tooltip
          content={<ChartTooltip currency={currency} valueLabel="Revenue" />}
          cursor={{ stroke: 'hsl(var(--border))' }}
        />
        <Area
          type="monotone"
          dataKey="revenue"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          fill="url(#revenueFill)"
          name="Revenue"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function OrdersChart({
  data,
  height = 220,
}: {
  data: { bucket: string; orders: number }[];
  height?: number;
}) {
  if (!data.length || data.every((d) => Number(d.orders) === 0)) {
    return (
      <EmptyState
        compact
        icon={LineChartIcon}
        title="No orders in this period"
        description="Order volume will appear here as soon as customers start buying."
      />
    );
  }

  const rows = data.map((d) => ({
    orders: Number(d.orders),
    label: formatDate(d.bucket, { day: 'numeric', month: 'short', year: undefined }),
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis dataKey="label" {...axisProps} minTickGap={24} />
        <YAxis {...axisProps} width={36} allowDecimals={false} />
        <Tooltip content={<ChartTooltip valueLabel="Orders" />} cursor={{ stroke: 'hsl(var(--border))' }} />
        <Line
          type="monotone"
          dataKey="orders"
          stroke="hsl(var(--accent))"
          strokeWidth={2}
          dot={false}
          name="Orders"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function HorizontalBarChart({
  data,
  currency,
  height = 260,
  valueKey = 'revenue',
}: {
  data: { name: string; revenue?: number; units?: number }[];
  currency?: CurrencyConfig;
  height?: number;
  valueKey?: 'revenue' | 'units';
}) {
  if (!data.length) {
    return (
      <EmptyState
        compact
        icon={LineChartIcon}
        title="Nothing to rank yet"
        description="This chart fills in once there are completed orders to compare."
      />
    );
  }

  const rows = data.map((d) => ({
    name: d.name.length > 26 ? `${d.name.slice(0, 25)}…` : d.name,
    value: Number(d[valueKey] ?? 0),
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
        <XAxis
          type="number"
          {...axisProps}
          tickFormatter={(v: number) => (currency ? formatMoneyCompact(v, currency) : String(v))}
        />
        <YAxis type="category" dataKey="name" {...axisProps} width={140} />
        <Tooltip
          content={<ChartTooltip currency={valueKey === 'revenue' ? currency : undefined} valueLabel={valueKey === 'revenue' ? 'Revenue' : 'Units'} />}
          cursor={{ fill: 'hsl(var(--muted))' }}
        />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} name={valueKey === 'revenue' ? 'Revenue' : 'Units'}>
          {rows.map((_, i) => (
            <Cell key={i} fill={SERIES[i % SERIES.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DateRangeTabs({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: number) => void;
}) {
  const ranges = [
    { days: 1, label: 'Today' },
    { days: 7, label: '7 days' },
    { days: 30, label: '30 days' },
    { days: 90, label: '90 days' },
    { days: 365, label: '1 year' },
  ];

  return (
    <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label="Date range">
      {ranges.map((range) => (
        <button
          key={range.days}
          type="button"
          role="tab"
          aria-selected={value === range.days}
          onClick={() => onChange(range.days)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            value === range.days ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {range.label}
        </button>
      ))}
    </div>
  );
}
