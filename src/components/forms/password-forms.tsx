'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound, MailCheck } from 'lucide-react';
import { toast } from 'sonner';

import { requestPasswordReset, resetPassword } from '@/lib/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormError, FormField } from '@/components/ui/form-field';

export function ForgotPasswordForm() {
  const [pending, setPending] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);

    const formData = new FormData(event.currentTarget);
    const result = await requestPasswordReset(null, formData);

    if (result.ok) {
      setSent(String(formData.get('email') ?? ''));
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  if (sent) {
    return (
      <div className="text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success/12">
          <MailCheck className="size-5 text-success" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold">Check your inbox</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          If <span className="font-medium text-foreground">{sent}</span> has an account, a password
          reset link is on its way. The link expires in one hour.
        </p>
        <Button asChild variant="outline" className="mt-6 w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-bold">Reset your password</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Enter the email you signed up with and we will send you a link.
      </p>

      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <FormError message={error} />
        <FormField id="email" label="Email" error={fieldErrors.email} required>
          <Input name="email" type="email" autoComplete="email" placeholder="you@example.com" required disabled={pending} />
        </FormField>
        <Button type="submit" className="w-full" size="lg" loading={pending} loadingText="Sending…">
          Send reset link
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Remembered it?{' '}
          <Link href="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);

    const result = await resetPassword(null, new FormData(event.currentTarget));

    if (result.ok) {
      toast.success('Password updated');
      router.push('/account');
      router.refresh();
      return;
    }

    setError(result.error);
    setFieldErrors(result.fieldErrors ?? {});
    setPending(false);
  }

  return (
    <div>
      <div className="flex size-12 items-center justify-center rounded-full bg-primary-soft">
        <KeyRound className="size-5 text-primary" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold">Choose a new password</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Pick something you have not used elsewhere.
      </p>

      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <FormError message={error} />
        <FormField id="password" label="New password" error={fieldErrors.password} required>
          <Input name="password" type="password" autoComplete="new-password" required disabled={pending} />
        </FormField>
        <FormField id="confirm_password" label="Confirm new password" error={fieldErrors.confirm_password} required>
          <Input name="confirm_password" type="password" autoComplete="new-password" required disabled={pending} />
        </FormField>
        <Button type="submit" className="w-full" size="lg" loading={pending} loadingText="Updating…">
          Update password
        </Button>
      </form>
    </div>
  );
}
