import type { Metadata } from 'next';

import { getNotifications } from '@/lib/queries/orders';
import { PageHeader } from '@/components/dashboard/shell';
import { NotificationList } from '@/components/dashboard/notification-list';
import type { Notification } from '@/types/database';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const notifications = (await getNotifications(50)) as unknown as Notification[];

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Order progress, price drops on saved items and back-in-stock alerts."
      />
      <NotificationList notifications={notifications} />
    </>
  );
}
