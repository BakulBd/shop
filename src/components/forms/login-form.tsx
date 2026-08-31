'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';

import { signIn } from '@/lib/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormError, FormField } from '@/components/ui/form-field';

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '';
  const linkError = searchParams.get('error');

  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    linkError === 'expired_link'
      ? 'That link has expired. Request a new one below.'
      : linkError === 'missing_code'
        ? 'That link was incomplete. Please try again.'
        : null,
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const [showPassword, setShowPassword] = React.useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const result = await signIn(null, formData);

    if (result.ok) {
      toast.success('Welcome back');
      router.push(result.data.redirectTo);
      router.refresh();
      return;
    }

    setError(result.error);
    setFieldErrors(result.fieldErrors ?? {});
    setPending(false);
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-bold">Sign in</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        New here?{' '}
        <Link
          href={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`}
          className="font-medium text-primary hover:underline"
        >
          Create an account
        </Link>
      </p>

      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />

        <FormError message={error} />

        <FormField id="email" label="Email" error={fieldErrors.email} required>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            disabled={pending}
          />
        </FormField>

        <FormField id="password" label="Password" error={fieldErrors.password} required>
          <div className="relative">
            <Input
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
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

        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm text-muted-foreground hover:text-foreground">
            Forgot your password?
          </Link>
        </div>

        <Button type="submit" className="w-full" size="lg" loading={pending} loadingText="Signing in…">
          Sign in
        </Button>
      </form>
    </div>
  );
}
