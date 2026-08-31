import Link from 'next/link';
import type { Metadata } from 'next';
import { ShieldCheck } from 'lucide-react';

import { requireUser } from '@/lib/auth/session';
import { roleLabels } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { ChangePasswordForm } from '@/components/forms/profile-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Security' };

export default async function AccountSettingsPage() {
  const session = await requireUser('/account/settings');
  const profile = session.profile!;

  return (
    <>
      <PageHeader title="Account & security" description="Password, account status and role." />

      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4" /> Account status
            </CardTitle>
            <CardDescription>What this account can do on the platform.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Role</dt>
                <dd className="mt-1">
                  <Badge variant="primarySoft">{roleLabels[profile.role]}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd className="mt-1">
                  <Badge variant={profile.status === 'active' ? 'success' : 'destructive'}>
                    {profile.status}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Member since</dt>
                <dd className="mt-1 font-medium">{formatDate(profile.created_at)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Email</dt>
                <dd className="mt-1 truncate font-medium">{profile.email}</dd>
              </div>
            </dl>

            {profile.role === 'customer' && (
              <div className="mt-5 rounded-lg border border-dashed p-4">
                <p className="text-sm font-medium">Want to sell here?</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Apply for a shop with this same account — your role changes once an administrator
                  approves you.
                </p>
                <Button asChild size="sm" variant="outline" className="mt-3">
                  <Link href="/vendor/apply">Apply to sell</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <ChangePasswordForm />
      </div>
    </>
  );
}
