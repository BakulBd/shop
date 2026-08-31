import type { Metadata } from 'next';

import { requireUser } from '@/lib/auth/session';
import { PageHeader } from '@/components/dashboard/shell';
import { ProfileForm } from '@/components/forms/profile-form';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const session = await requireUser('/account/profile');

  return (
    <>
      <PageHeader title="Profile" description="Your name, photo and contact number." />
      <div className="max-w-2xl">
        <ProfileForm profile={session.profile!} />
      </div>
    </>
  );
}
