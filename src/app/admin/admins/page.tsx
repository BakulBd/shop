import type { Metadata } from 'next';
import { ShieldAlert } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listAdmins } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { AdminTeam } from '@/components/dashboard/permission-editor';

export const metadata: Metadata = { title: 'Admin team' };

export default async function AdminTeamPage() {
  const session = await requireAdmin('admins.manage');
  const admins = await listAdmins();

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Admin team"
        description="Who can administer the platform, and exactly what each of them may do."
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Only a super admin can promote accounts or change permissions — that rule lives in the
          database, not in this page. To add an administrator, find the person under{' '}
          <strong>Users</strong> and change their role, then grant permissions here.
        </p>
      </div>

      <AdminTeam admins={admins} currentUserId={session.user!.id} />
    </AdminShell>
  );
}
