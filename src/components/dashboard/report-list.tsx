'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Flag, X } from 'lucide-react';
import { toast } from 'sonner';

import { formatDateTime } from '@/lib/utils';
import { resolveReport } from '@/lib/actions/admin';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import type { Report, ReportStatus } from '@/types/database';

type Row = Report & { reporter: { full_name: string | null } | null };

const TARGET_LINK: Record<string, (id: string) => string | null> = {
  product: () => null,
  shop: () => null,
  review: () => null,
  user: (id) => `/admin/users/${id}`,
  order: () => null,
};

export function ReportList({ reports, canWrite }: { reports: Row[]; canWrite: boolean }) {
  const router = useRouter();
  const [target, setTarget] = React.useState<{ report: Row; status: ReportStatus } | null>(null);
  const [note, setNote] = React.useState('');
  const [pending, setPending] = React.useState(false);

  async function apply() {
    if (!target || pending) return;
    setPending(true);
    const result = await resolveReport(target.report.id, target.status, note.trim() || undefined);
    if (result.ok) {
      toast.success(result.message ?? 'Report updated');
      setTarget(null);
      setNote('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  if (!reports.length) {
    return (
      <EmptyState
        icon={Flag}
        title="No reports"
        description="When a customer flags a product, shop or review, it lands here with their reason so you can act on it."
      />
    );
  }

  return (
    <>
      <ul className="space-y-3">
        {reports.map((report) => {
          const link = TARGET_LINK[report.target_type]?.(report.target_id);
          return (
            <li key={report.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="muted" className="capitalize">
                      {report.target_type}
                    </Badge>
                    <Badge variant="warning" className="capitalize">
                      {report.reason.replace(/_/g, ' ')}
                    </Badge>
                    <StatusBadge status={report.status} />
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(report.created_at)}
                    </span>
                  </div>

                  <p className="mt-2 whitespace-pre-line text-sm">{report.description}</p>

                  <p className="mt-2 text-xs text-muted-foreground">
                    Reported by {report.reporter?.full_name ?? 'a customer'} ·{' '}
                    <span className="font-mono">{report.target_id.slice(0, 8)}</span>
                    {link && (
                      <>
                        {' · '}
                        <Link href={link} className="text-primary hover:underline">
                          Open target
                        </Link>
                      </>
                    )}
                  </p>

                  {report.resolution_note && (
                    <p className="mt-2 rounded-lg bg-muted/60 p-2.5 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">Resolution: </span>
                      {report.resolution_note}
                    </p>
                  )}
                </div>

                {canWrite && report.status !== 'resolved' && report.status !== 'dismissed' && (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" onClick={() => setTarget({ report, status: 'resolved' })}>
                      <Check className="size-4" /> Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setTarget({ report, status: 'dismissed' })}
                    >
                      <X className="size-4" /> Dismiss
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog open={Boolean(target)} onOpenChange={(v) => !pending && !v && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {target?.status === 'resolved' ? 'Resolve this report?' : 'Dismiss this report?'}
            </DialogTitle>
            <DialogDescription>
              {target?.status === 'resolved'
                ? 'Record what you did so the next administrator has the context.'
                : 'Dismissing marks it as needing no action. The reporter is not notified.'}
            </DialogDescription>
          </DialogHeader>

          <div>
            <Label htmlFor="report-note">Note (internal)</Label>
            <Textarea
              id="report-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={500}
              className="mt-1.5"
              disabled={pending}
              placeholder="Contacted the vendor and the listing was corrected…"
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={apply} loading={pending} loadingText="Saving…">
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
