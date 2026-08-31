import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth/session';
import { listBanners } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { BannerManager } from '@/components/dashboard/banner-manager';

export const metadata: Metadata = { title: 'Banners' };

export default async function AdminBannersPage() {
  const session = await requireAdmin('banners.write');
  const banners = await listBanners();

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Banners"
        description="Homepage merchandising. Changes are live within two minutes of saving."
      />
      <BannerManager banners={banners} />
    </AdminShell>
  );
}
