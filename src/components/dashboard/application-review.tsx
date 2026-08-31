'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, HelpCircle, Mail, Phone, X } from 'lucide-react';
import { toast } from 'sonner';

import { formatDate } from '@/lib/utils';
import { approveApplication, rejectApplication, requestApplicationInfo } from '@/lib/actions/admin';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import type { ShopkeeperApplication } from '@/types/database';

type Row = ShopkeeperApplication & {
  applicant: { id: string; full_name: string | null; avatar_url: string | null } | null;
};

type Action = 'approve' | 'reject' | 'info';

export function ApplicationCard({ application }: { application: Row }) {
  const router = useRouter();
  const [action, setAction] = React.useState<Action | null>(null);
  const [reason, setReason] = React.useState('');
  const [commission, setCommission] = React.useState('0');
  const [pending, setPending] = React.useState(false);

  const open = application.status === 'pending' || application.status === 'more_info_requested';

  async function submit() {
    if (!action || pending) return;
    setPending(true);

    const result =
      action === 'approve'
        ? await approveApplication(application.id, Number(commission) || 0)
        : action === 'reject'
          ? await rejectApplication(application.id, reason)
          : await requestApplicationInfo(application.id, reason);

    if (result.ok) {
      toast.success(result.message ?? 'Done');
      setAction(null);
      setReason('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  return (
    <article className="rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold">{application.business_name}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {application.applicant?.full_name ?? 'Applicant'} · submitted{' '}
            {formatDate(application.created_at)}
          </p>
        </div>
        <StatusBadge status={application.status} />
      </div>

      {application.business_description && (
        <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">
          {application.business_description}
        </p>
      )}

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">Contact</dt>
          <dd className="mt-1 space-y-1">
            <a
              href={`mailto:${application.contact_email}`}
              className="flex items-center gap-1.5 hover:text-primary"
            >
              <Mail className="size-3.5" /> {application.contact_email}
            </a>
            <a
              href={`tel:${application.contact_phone.replace(/\s/g, '')}`}
              className="flex items-center gap-1.5 hover:text-primary"
            >
              <Phone className="size-3.5" /> {application.contact_phone}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">Business details</dt>
          <dd className="mt-1 space-y-1 text-muted-foreground">
            {application.business_address && <p>{application.business_address}</p>}
            {application.business_registration_no && (
              <p>
                Registration <span className="font-mono">{application.business_registration_no}</span>
              </p>
            )}
            {application.website && (
              <a
                href={application.website}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="block truncate text-primary hover:underline"
              >
                {application.website}
              </a>
            )}
            {!application.business_address &&
              !application.business_registration_no &&
              !application.website && <p>Not supplied</p>}
          </dd>
        </div>
      </dl>

      {application.rejection_reason && (
        <p className="mt-3 rounded-lg bg-destructive/8 p-3 text-sm text-destructive">
          Rejected: {application.rejection_reason}
        </p>
      )}
      {application.admin_notes && application.status === 'more_info_requested' && (
        <p className="mt-3 rounded-lg bg-warning/10 p-3 text-sm">
          <Badge variant="warning" className="mr-2">
            Info requested
          </Badge>
          {application.admin_notes}
        </p>
      )}

      {open && (
        <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
          <Button size="sm" onClick={() => setAction('approve')}>
            <Check className="size-4" /> Approve &amp; create shop
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAction('info')}>
            <HelpCircle className="size-4" /> Request more info
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:bg-destructive/10"
            onClick={() => setAction('reject')}
          >
            <X className="size-4" /> Reject
          </Button>
        </div>
      )}

      <Dialog open={Boolean(action)} onOpenChange={(v) => !pending && !v && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {action === 'approve'
                ? `Approve ${application.business_name}?`
                : action === 'reject'
                  ? `Reject ${application.business_name}?`
                  : 'Request more information'}
            </DialogTitle>
            <DialogDescription>
              {action === 'approve'
                ? 'This promotes the applicant to a vendor and creates their shop, live immediately. The action is recorded in the audit log.'
                : action === 'reject'
                  ? 'The applicant is notified with your reason. They can apply again later.'
                  : 'The applicant is notified and can edit and resubmit their application.'}
            </DialogDescription>
          </DialogHeader>

          {action === 'approve' ? (
            <div>
              <Label htmlFor="commission">Commission rate (%)</Label>
              <Input
                id="commission"
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="no-spinner mt-1.5"
                disabled={pending}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Recorded on the shop for future payout calculations. Leave at 0 for no commission.
              </p>
            </div>
          ) : (
            <div>
              <Label htmlFor="reason" required>
                {action === 'reject' ? 'Reason for rejection' : 'What do you need from them?'}
              </Label>
              <Textarea
                id="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={500}
                className="mt-1.5"
                disabled={pending}
                placeholder={
                  action === 'reject'
                    ? 'The business details could not be verified…'
                    : 'Please upload a copy of your trade licence…'
                }
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant={action === 'reject' ? 'destructive' : 'default'}
              onClick={submit}
              loading={pending}
              loadingText="Saving…"
              disabled={action !== 'approve' && reason.trim().length < 3}
            >
              {action === 'approve' ? 'Approve vendor' : action === 'reject' ? 'Reject' : 'Send request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
