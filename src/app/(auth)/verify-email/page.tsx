import Link from 'next/link';
import type { Metadata } from 'next';
import { MailCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Verify your email',
  robots: { index: false, follow: false },
};

export default function VerifyEmailPage() {
  return (
    <div className="text-center">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft">
        <MailCheck className="size-5 text-primary" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold">Confirm your email</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        We sent you a confirmation link. Open it on this device to finish setting up your account.
      </p>
      <Button asChild variant="outline" className="mt-6 w-full">
        <Link href="/login">Back to sign in</Link>
      </Button>
    </div>
  );
}
