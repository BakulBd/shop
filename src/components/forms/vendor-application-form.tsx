'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { submitVendorApplication } from '@/lib/actions/vendor';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, FormField } from '@/components/ui/form-field';
import type { ShopkeeperApplication } from '@/types/database';

export function VendorApplicationForm({
  application,
  defaultEmail,
  isOpen,
}: {
  application: ShopkeeperApplication | null;
  defaultEmail: string;
  isOpen: boolean;
}) {
  const [pending, setPending] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [accepted, setAccepted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    formData.set('accept_terms', accepted ? 'true' : 'false');

    const result = await submitVendorApplication(null, formData);

    if (result.ok) {
      toast.success(result.message ?? 'Application submitted');
      setSubmitted(true);
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  if (submitted || application?.status === 'pending') {
    return (
      <StatusCard
        icon={Clock}
        tone="warning"
        title="Application under review"
        body="Our team reviews new vendors within about two business days. You will get a notification the moment there is a decision — nothing else is needed from you."
        meta={application ? `Submitted ${formatDate(application.created_at)}` : undefined}
      />
    );
  }

  if (application?.status === 'approved') {
    return (
      <StatusCard
        icon={CheckCircle2}
        tone="success"
        title="You are approved"
        body="Your shop is live. Head to the vendor dashboard to add products, set your stock levels and start selling."
        action={{ label: 'Open vendor dashboard', href: '/vendor' }}
      />
    );
  }

  if (application?.status === 'rejected') {
    return (
      <StatusCard
        icon={XCircle}
        tone="destructive"
        title="Application not approved"
        body={application.rejection_reason ?? 'Your application did not meet the current requirements.'}
        meta={application.reviewed_at ? `Reviewed ${formatDate(application.reviewed_at)}` : undefined}
      />
    );
  }

  const needsMoreInfo = application?.status === 'more_info_requested';

  return (
    <Card>
      <CardHeader>
        <CardTitle>{needsMoreInfo ? 'Update your application' : 'Apply to sell'}</CardTitle>
        <CardDescription>
          Tell us about your business. An administrator reviews every application before a shop goes
          live, which is what keeps the marketplace trustworthy for buyers.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {needsMoreInfo && application.admin_notes && (
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="font-medium">We need a little more from you</p>
              <p className="mt-0.5 text-muted-foreground">{application.admin_notes}</p>
            </div>
          </div>
        )}

        {!isOpen && (
          <div className="mb-5 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Vendor registration is paused at the moment. You can still fill this in — it will be
            reviewed when applications reopen.
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError message={error} />

          <FormField
            id="business_name"
            label="Business or shop name"
            error={fieldErrors.business_name}
            hint="This becomes your public shop name and web address."
            required
          >
            <Input
              name="business_name"
              defaultValue={application?.business_name}
              required
              disabled={pending}
              maxLength={120}
            />
          </FormField>

          <FormField
            id="business_description"
            label="What do you sell?"
            error={fieldErrors.business_description}
            hint="At least 30 characters. Buyers see this on your shop page."
            required
          >
            <Textarea
              name="business_description"
              defaultValue={application?.business_description ?? ''}
              rows={4}
              required
              disabled={pending}
              maxLength={2000}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="contact_email" label="Contact email" error={fieldErrors.contact_email} required>
              <Input
                name="contact_email"
                type="email"
                defaultValue={application?.contact_email ?? defaultEmail}
                required
                disabled={pending}
              />
            </FormField>
            <FormField id="contact_phone" label="Contact phone" error={fieldErrors.contact_phone} required>
              <Input
                name="contact_phone"
                type="tel"
                defaultValue={application?.contact_phone ?? ''}
                required
                disabled={pending}
              />
            </FormField>
          </div>

          <FormField id="business_address" label="Business address" error={fieldErrors.business_address}>
            <Input
              name="business_address"
              defaultValue={application?.business_address ?? ''}
              disabled={pending}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="business_registration_no"
              label="Trade licence / registration"
              error={fieldErrors.business_registration_no}
              hint="Optional, but speeds up review."
            >
              <Input
                name="business_registration_no"
                defaultValue={application?.business_registration_no ?? ''}
                disabled={pending}
              />
            </FormField>
            <FormField id="website" label="Website or social page" error={fieldErrors.website}>
              <Input
                name="website"
                type="url"
                placeholder="https://"
                defaultValue={application?.website ?? ''}
                disabled={pending}
              />
            </FormField>
          </div>

          <div className="flex items-start gap-2.5 pt-1">
            <Checkbox
              id="vendor_terms"
              checked={accepted}
              onCheckedChange={(v) => setAccepted(v === true)}
              disabled={pending}
            />
            <Label htmlFor="vendor_terms" className="text-sm font-normal leading-snug text-muted-foreground">
              I confirm the information above is accurate and I accept the{' '}
              <Link href="/legal/terms" className="font-medium text-foreground hover:underline">
                vendor terms
              </Link>
              .
            </Label>
          </div>
          {fieldErrors.accept_terms && (
            <p role="alert" className="text-xs text-destructive">
              {fieldErrors.accept_terms[0]}
            </p>
          )}

          <Button type="submit" size="lg" loading={pending} loadingText="Submitting…">
            {needsMoreInfo ? 'Resubmit application' : 'Submit application'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function StatusCard({
  icon: Icon,
  tone,
  title,
  body,
  meta,
  action,
}: {
  icon: typeof Clock;
  tone: 'success' | 'warning' | 'destructive';
  title: string;
  body: string;
  meta?: string;
  action?: { label: string; href: string };
}) {
  const tones = {
    success: 'bg-success/12 text-success',
    warning: 'bg-warning/15 text-warning',
    destructive: 'bg-destructive/12 text-destructive',
  } as const;

  return (
    <Card>
      <CardContent className="pt-6 text-center">
        <div className={`mx-auto flex size-12 items-center justify-center rounded-full ${tones[tone]}`}>
          <Icon className="size-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold">{title}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p>
        {meta && <p className="mt-2 text-xs text-muted-foreground">{meta}</p>}
        {action && (
          <Button asChild className="mt-5">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
