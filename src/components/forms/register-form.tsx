'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Eye, EyeOff, MailCheck } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { signUp } from '@/lib/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { FormError, FormField } from '@/components/ui/form-field';

/** Live feedback so the rules are visible before submitting, not after. */
function PasswordChecklist({ value }: { value: string }) {
  const rules = [
    { label: 'At least 8 characters', ok: value.length >= 8 },
    { label: 'Contains a letter', ok: /[a-z]/i.test(value) },
    { label: 'Contains a number', ok: /\d/.test(value) },
  ];
  return (
    <ul className="mt-2 space-y-1">
      {rules.map((rule) => (
        <li
          key={rule.label}
          className={cn(
            'flex items-center gap-1.5 text-xs transition-colors',
            rule.ok ? 'text-success' : 'text-muted-foreground',
          )}
        >
          <Check className={cn('size-3', !rule.ok && 'opacity-30')} aria-hidden="true" />
          {rule.label}
        </li>
      ))}
    </ul>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '';

  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [accepted, setAccepted] = React.useState(false);
  const [sentTo, setSentTo] = React.useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    formData.set('accept_terms', accepted ? 'true' : 'false');
    const email = String(formData.get('email') ?? '');

    const result = await signUp(null, formData);

    if (result.ok) {
      if (result.data.needsVerification) {
        setSentTo(email);
        setPending(false);
        return;
      }
      toast.success('Account created');
      router.push(next || '/account');
      router.refresh();
      return;
    }

    setError(result.error);
    setFieldErrors(result.fieldErrors ?? {});
    setPending(false);
  }

  if (sentTo) {
    return (
      <div className="text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success/12">
          <MailCheck className="size-5 text-success" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold">Check your inbox</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>.
          Open it to activate your account.
        </p>
        <p className="mt-6 text-sm text-muted-foreground">
          Nothing arrived? Check your spam folder, or{' '}
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="font-medium text-primary hover:underline"
          >
            try a different address
          </button>
          .
        </p>
        <Button asChild variant="outline" className="mt-6 w-full">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-bold">Create your account</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Already have one?{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>

      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <FormError message={error} />

        <FormField id="full_name" label="Full name" error={fieldErrors.full_name} required>
          <Input name="full_name" autoComplete="name" placeholder="Ayesha Siddiqua" required disabled={pending} />
        </FormField>

        <FormField id="email" label="Email" error={fieldErrors.email} required>
          <Input name="email" type="email" autoComplete="email" placeholder="you@example.com" required disabled={pending} />
        </FormField>

        <FormField id="password" label="Password" error={fieldErrors.password} required>
          <div className="relative">
            <Input
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={pending}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground hover:bg-muted"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </FormField>
        {password.length > 0 && <PasswordChecklist value={password} />}

        <FormField id="confirm_password" label="Confirm password" error={fieldErrors.confirm_password} required>
          <Input
            name="confirm_password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            disabled={pending}
          />
        </FormField>

        <div className="flex items-start gap-2.5 pt-1">
          <Checkbox
            id="accept_terms"
            checked={accepted}
            onCheckedChange={(v) => setAccepted(v === true)}
            disabled={pending}
            aria-describedby={fieldErrors.accept_terms ? 'accept_terms-error' : undefined}
          />
          <Label htmlFor="accept_terms" className="text-sm font-normal leading-snug text-muted-foreground">
            I agree to the{' '}
            <Link href="/legal/terms" className="font-medium text-foreground hover:underline">
              terms of service
            </Link>{' '}
            and{' '}
            <Link href="/legal/privacy" className="font-medium text-foreground hover:underline">
              privacy policy
            </Link>
            .
          </Label>
        </div>
        {fieldErrors.accept_terms && (
          <p id="accept_terms-error" role="alert" className="text-xs text-destructive">
            {fieldErrors.accept_terms[0]}
          </p>
        )}

        <Button type="submit" className="w-full" size="lg" loading={pending} loadingText="Creating account…">
          Create account
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          Want to sell?{' '}
          <Link href="/vendor/apply" className="font-medium text-foreground hover:underline">
            Register first, then apply for a shop.
          </Link>
        </p>
      </form>
    </div>
  );
}
