import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { SettingsForm } from '@/components/dashboard/settings-form';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  const session = await requireAdmin('settings.write');
  const settings = await getSettings();

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Platform settings"
        description="Business configuration lives in the database, not in the code — so none of this needs a deploy."
      />
      <SettingsForm settings={settings} />
    </AdminShell>
  );
}
