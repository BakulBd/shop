import { Suspense } from 'react';
import type { Metadata } from 'next';

import { RegisterForm } from '@/components/forms/register-form';
import { Skeleton } from '@/components/ui/skeleton';

export const metadata: Metadata = {
  title: 'Create an account',
  description: 'Create an account to shop, save products and track your orders.',
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <RegisterForm />
    </Suspense>
  );
}
