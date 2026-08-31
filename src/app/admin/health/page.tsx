import Link from 'next/link';
import type { Metadata } from 'next';
import {
  AlertTriangle, CheckCircle2, Clock, Database, HardDrive, HeartPulse, ImageOff,
  Package, ShieldCheck, ShoppingCart, XCircle, Zap,
} from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { getSystemHealth } from '@/lib/queries/admin';
import { formatDateTime, relativeTime } from '@/lib/utils';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';

export const metadata: Metadata = { title: 'System health' };

// Always show live numbers here — a cached health page is worse than none.
export const dynamic = 'force-dynamic';

type Tone = 'ok' | 'warn' | 'bad';

function StatusRow({
  label,
  value,
  tone = 'ok',
  detail,
  href,
}: {
  label: string;
  value: string | number;
  tone?: Tone;
  detail?: string;
  href?: string;
}) {
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'warn' ? AlertTriangle : XCircle;
  const colour =
    tone === 'ok' ? 'text-success' : tone === 'warn' ? 'text-warning' : 'text-destructive';

  const body = (
    <div className="flex items-start gap-3 py-3">
      <Icon className={`mt-0.5 size-4 shrink-0 ${colour}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
      <span className="shrink-0 text-sm font-semibold tabular-nums">{value}</span>
    </div>
  );

  return href ? (
    <Link href={href} className="-mx-2 block rounded-lg px-2 transition-colors hover:bg-muted/50">
      {body}
    </Link>
  ) : (
    body
  );
}

export default async function SystemHealthPage() {
  const session = await requireAdmin('analytics.read');
  const health = await getSystemHealth();

  if (!health) {
    return (
      <AdminShell role={session.profile!.role} permissions={session.permissions}>
        <PageHeader title="System health" />
        <EmptyState
          icon={HeartPulse}
          title="Health data unavailable"
          description="The health probe could not be read. Check that the latest migrations have been applied to this Supabase project."
        />
      </AdminShell>
    );
  }

  const rlsComplete = health.rls.tables_protected === health.rls.tables_total;
  const rlsPercent = Math.round((health.rls.tables_protected / health.rls.tables_total) * 100);
  const heartbeat = health.jobs.find((j) => j.job === 'heartbeat');
  const recovery = health.jobs.find((j) => j.job === 'abandoned_carts');

  const heartbeatAge = heartbeat?.last_run
    ? (Date.now() - new Date(heartbeat.last_run).getTime()) / 3600000
    : null;
  // The keep-alive runs every 6 hours; 24h without one means the project may pause.
  const heartbeatTone: Tone =
    heartbeatAge === null ? 'bad' : heartbeatAge < 12 ? 'ok' : heartbeatAge < 24 ? 'warn' : 'bad';

  const queueTotal = Object.values(health.queues).reduce((sum, n) => sum + Number(n), 0);
  const overall: Tone =
    !rlsComplete || heartbeatTone === 'bad' ? 'bad' : queueTotal > 0 || heartbeatTone === 'warn' ? 'warn' : 'ok';

  const recoveryRate =
    Number(health.commerce.carts_abandoned) + Number(health.commerce.carts_recovered_30d) > 0
      ? Math.round(
          (Number(health.commerce.carts_recovered_30d) /
            (Number(health.commerce.carts_abandoned) + Number(health.commerce.carts_recovered_30d))) *
            100,
        )
      : 0;

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="System health"
        description={`Live probe run at ${formatDateTime(health.checked_at)}.`}
        actions={
          <Badge variant={overall === 'ok' ? 'success' : overall === 'warn' ? 'warning' : 'destructive'}>
            {overall === 'ok' ? 'All systems normal' : overall === 'warn' ? 'Needs attention' : 'Action required'}
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
              <Database className="size-3.5" /> Database
            </div>
            <p className="mt-2 font-display text-2xl font-bold">
              {health.database.latency_ms}
              <span className="text-base font-medium text-muted-foreground">ms</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              PostgreSQL {health.database.version.split(' ')[0]} · {health.database.size}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
              <ShieldCheck className="size-3.5" /> Row Level Security
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums">
              {health.rls.tables_protected}/{health.rls.tables_total}
            </p>
            <Progress
              value={rlsPercent}
              className="mt-2 h-1.5"
              indicatorClassName={rlsComplete ? 'bg-success' : 'bg-destructive'}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {health.rls.policies} policies active
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
              <Zap className="size-3.5" /> Keep-alive
            </div>
            <p className="mt-2 font-display text-2xl font-bold">
              {heartbeat?.last_run ? relativeTime(heartbeat.last_run) : 'Never'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {heartbeat ? `${heartbeat.runs_24h} run(s) in 24h` : 'Cron has not run yet'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
              <HardDrive className="size-3.5" /> Storage
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums">
              {health.storage.buckets.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">buckets configured</p>
          </CardContent>
        </Card>
      </div>

      {!rlsComplete && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm"
        >
          <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-medium text-destructive">
              {health.rls.tables_total - health.rls.tables_protected} table(s) have no Row Level
              Security
            </p>
            <p className="mt-0.5 text-muted-foreground">
              Unprotected: {health.rls.unprotected_tables.join(', ') || 'unknown'}. Anything readable
              without RLS is readable by every signed-in user. Re-run the migrations to fix this.
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="size-4" /> Work queues
            </CardTitle>
            <CardDescription>Things waiting on a human decision.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <StatusRow
              label="Vendor applications"
              value={health.queues.pending_applications}
              tone={health.queues.pending_applications > 0 ? 'warn' : 'ok'}
              href="/admin/applications"
            />
            <StatusRow
              label="Products awaiting review"
              value={health.queues.products_awaiting_review}
              tone={health.queues.products_awaiting_review > 0 ? 'warn' : 'ok'}
              href="/admin/products?status=pending_review"
            />
            <StatusRow
              label="Reviews to moderate"
              value={health.queues.reviews_awaiting_moderation}
              tone={health.queues.reviews_awaiting_moderation > 0 ? 'warn' : 'ok'}
              href="/admin/reviews?status=pending"
            />
            <StatusRow
              label="Open abuse reports"
              value={health.queues.open_reports}
              tone={health.queues.open_reports > 0 ? 'warn' : 'ok'}
              href="/admin/reports"
            />
            <StatusRow
              label="Orders awaiting vendor action"
              value={health.queues.orders_awaiting_action}
              tone={health.queues.orders_awaiting_action > 5 ? 'warn' : 'ok'}
              detail="Vendors fulfil these; chase them if the number keeps climbing."
              href="/admin/orders?status=pending"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Package className="size-4" /> Catalogue quality
            </CardTitle>
            <CardDescription>Issues that quietly cost conversions.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <StatusRow
              label="Active products with no image"
              value={health.catalogue.products_without_images}
              tone={health.catalogue.products_without_images > 0 ? 'warn' : 'ok'}
              detail="These convert far worse than listings with photos."
              href="/admin/products?status=active"
            />
            <StatusRow
              label="Out of stock"
              value={health.catalogue.products_out_of_stock}
              tone={health.catalogue.products_out_of_stock > 0 ? 'warn' : 'ok'}
              detail="Still listed, but cannot be bought."
            />
            <StatusRow
              label="Low stock"
              value={health.catalogue.products_low_stock}
              tone={health.catalogue.products_low_stock > 0 ? 'warn' : 'ok'}
            />
            <StatusRow
              label="Active shops with no products"
              value={health.catalogue.shops_without_products}
              tone={health.catalogue.shops_without_products > 0 ? 'warn' : 'ok'}
              detail="Approved vendors who have not listed anything yet."
              href="/admin/shops?status=active"
            />
            <StatusRow
              label="Categories with no products"
              value={health.catalogue.categories_empty}
              tone={health.catalogue.categories_empty > 0 ? 'warn' : 'ok'}
              detail="Empty categories are dead ends for shoppers."
              href="/admin/categories"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="size-4" /> Cart recovery
            </CardTitle>
            <CardDescription>
              Idle carts are nudged automatically, at most twice and never more than once a day.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="font-display text-2xl font-bold tabular-nums">
                  {health.commerce.carts_active}
                </p>
                <p className="text-xs text-muted-foreground">Active carts</p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-warning">
                  {health.commerce.carts_abandoned}
                </p>
                <p className="text-xs text-muted-foreground">Abandoned</p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-success">
                  {health.commerce.carts_recovered_30d}
                </p>
                <p className="text-xs text-muted-foreground">Recovered (30d)</p>
              </div>
            </div>

            <Separator className="my-4" />

            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Recovery rate</span>
              <span className="font-medium tabular-nums">{recoveryRate}%</span>
            </div>
            <Progress value={recoveryRate} className="mt-2 h-1.5" indicatorClassName="bg-success" />

            <div className="mt-4 divide-y">
              <StatusRow
                label="Recovery job"
                value={recovery?.last_run ? relativeTime(recovery.last_run) : 'Never'}
                tone={recovery ? 'ok' : 'warn'}
                detail={
                  recovery
                    ? `${recovery.runs_24h} run(s) in 24h, ${recovery.failures_24h} failed`
                    : 'Schedule /api/cron/abandoned-carts to enable this.'
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="size-4" /> Storage buckets
            </CardTitle>
            <CardDescription>
              All buckets are public-read; writes are restricted by path to the owner.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {health.storage.buckets.length === 0 ? (
              <EmptyState
                compact
                icon={ImageOff}
                title="No buckets configured"
                description="Run the storage migration to create the avatar, shop, product, category and banner buckets."
              />
            ) : (
              <ul className="divide-y">
                {health.storage.buckets.map((bucket) => (
                  <li key={bucket.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-mono text-xs">{bucket.id}</span>
                    <span className="flex items-center gap-2">
                      <Badge variant={bucket.public ? 'muted' : 'success'}>
                        {bucket.public ? 'public read' : 'private'}
                      </Badge>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {bucket.limit_mb} MB limit
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <Separator className="my-4" />

            <div className="divide-y">
              <StatusRow
                label="Keep-alive schedule"
                value={heartbeatTone === 'ok' ? 'Healthy' : heartbeatTone === 'warn' ? 'Late' : 'Not running'}
                tone={heartbeatTone}
                detail={
                  heartbeat?.last_run
                    ? `Last heartbeat ${formatDateTime(heartbeat.last_run)}. A free Supabase project pauses after ~7 days of inactivity.`
                    : 'Set CRON_SECRET and schedule /api/cron/keepalive so the project never pauses.'
                }
              />
              <StatusRow
                label="Active coupons"
                value={health.commerce.coupons_active}
                href="/admin/coupons"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">How this page is produced</p>
        <p className="mt-1">
          A single <code className="font-mono text-xs">system_health()</code> call reads
          <code className="mx-1 font-mono text-xs">pg_class</code> and
          <code className="mx-1 font-mono text-xs">pg_policies</code> for RLS coverage, the storage
          catalogue for buckets, and the <code className="mx-1 font-mono text-xs">job_runs</code>
          table for scheduled jobs — then counts each queue. It requires the
          <code className="mx-1 font-mono text-xs">analytics.read</code> permission and is checked
          inside the database, not here.
        </p>
        <Button asChild size="sm" variant="outline" className="mt-3">
          <Link href="/admin/health">Re-run the probe</Link>
        </Button>
      </div>
    </AdminShell>
  );
}
