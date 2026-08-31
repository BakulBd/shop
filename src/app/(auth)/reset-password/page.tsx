import type { Metadata } from 'next';

import { ResetPasswordForm } from '@/components/forms/password-forms';

export const metadata: Metadata = {
  title: 'Choose a new password',
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
