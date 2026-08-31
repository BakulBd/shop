import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { FileText, Search } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listAuditLogs } from '@/lib/queries/admin';
import { formatDateTime } from '@/lib/utils';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';

export const metadata: Metadata = { title: 'Audit log' };

const ENTITY_TABS = [
  { value: '', label: 'All' },
  { value: 'order', label: 'Orders' },
  { value: 'order_shop', label: 'Fulfilment' },
  { value: 'profile', label: 'Accounts' },
  { value: 'shop', label: 'Shops' },
  { value: 'product', label: 'Products' },
  { value: 'shopkeeper_application', label: 'Applications' },
];

/** Colour by verb so scanning a long log is fast. */
function actionTone(action: string) {
  if (/deleted|rejected|suspended|cancelled/.test(action)) return 'destructive' as const;
  if (/approved|created|activated/.test(action)) return 'success' as const;
  if (/changed|moderated|updated/.test(action)) return 'warning' as const;
  return 'muted' as const;
}

interface PageProps {
  searchParams: Promise<{ q?: string; entity?: string; page?: string }>;
}

export default async function AdminAuditPage({ searchParams }: PageProps) {
  const session = await requireAdmin('audit_logs.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);

  const { logs, total, totalPages } = await listAuditLogs({
    q: params.q,
    entityType: params.entity || undefined,
    page,
    limit: 40,
  });

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Audit log"
        description={`${total} recorded action${total === 1 ? '' : 's'}. Append-only — nothing here can be edited or deleted, including by a super admin.`}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filter by entity" className="flex flex-wrap gap-1.5">
          {ENTITY_TABS.map((tab) => {
            const active = (params.entity ?? '') === tab.value;
            const query = new URLSearchParams();
            if (tab.value) query.set('entity', tab.value);
            if (params.q) query.set('q', params.q);
            return (
              <Link
                key={tab.value || 'all'}
                href={`/admin/audit${query.toString() ? `?${query}` : ''}`}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <form className="ml-auto flex gap-2" role="search">
          {params.entity && <input type="hidden" name="entity" value={params.entity} />}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              defaultValue={params.q}
              placeholder="Action or actor email"
              className="h-9 w-48 pl-8 sm:w-60"
              aria-label="Search audit log"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      </div>

      {logs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={params.q ? `Nothing matches “${params.q}”` : 'No entries yet'}
          description="Approvals, role changes, order status changes and moderation decisions are all recorded here automatically."
          action={{ label: 'Clear filters', href: '/admin/audit' }}
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {logs.map((log) => (
            <li key={log.id} className="flex flex-wrap items-start gap-3 p-4">
              <Badge variant={actionTone(log.action)} className="shrink-0 font-mono text-[11px]">
                {log.action}
              </Badge>

              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-medium">{log.actor_email ?? 'System'}</span>
                  <span className="text-muted-foreground">
                    {' '}
                    on {log.entity_type}
                    {log.entity_id ? ` ${log.entity_id.slice(0, 8)}` : ''}
                  </span>
                </p>
                {(log.old_data || log.new_data) && (
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                    {log.old_data ? `${JSON.stringify(log.old_data)} → ` : ''}
                    {log.new_data ? JSON.stringify(log.new_data) : ''}
                  </p>
                )}
              </div>

              <time className="shrink-0 text-xs text-muted-foreground" dateTime={log.created_at}>
                {formatDateTime(log.created_at)}
              </time>
            </li>
          ))}
        </ul>
      )}

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
