'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell, BellOff, CheckCheck, Megaphone, Package, ShieldAlert, Star, Store, Wallet,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn, relativeTime } from '@/lib/utils';
import { markAllNotificationsRead, markNotificationRead } from '@/lib/actions/account';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import type { Notification, NotificationType } from '@/types/database';

const ICONS: Record<NotificationType, typeof Bell> = {
  order: Package,
  payment: Wallet,
  shop: Store,
  product: Package,
  promotion: Megaphone,
  review: Star,
  account: ShieldAlert,
  system: Bell,
};

export function NotificationList({ notifications }: { notifications: Notification[] }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  const unread = notifications.filter((n) => !n.read).length;

  async function markAll() {
    if (pending) return;
    setPending(true);
    const result = await markAllNotificationsRead();
    if (result.ok) {
      toast.success(result.message ?? 'All caught up');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  async function open(notification: Notification) {
    if (!notification.read) {
      await markNotificationRead(notification.id);
      router.refresh();
    }
    if (notification.link) router.push(notification.link);
  }

  if (!notifications.length) {
    return (
      <EmptyState
        icon={BellOff}
        title="No notifications"
        description="Order updates, price drops on saved items and back-in-stock alerts will land here."
        action={{ label: 'Browse products', href: '/products' }}
      />
    );
  }

  return (
    <div>
      {unread > 0 && (
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            {unread} unread notification{unread === 1 ? '' : 's'}
          </p>
          <Button variant="outline" size="sm" onClick={markAll} loading={pending} loadingText="Marking…">
            <CheckCheck className="size-4" />
            Mark all read
          </Button>
        </div>
      )}

      <ul className="divide-y rounded-xl border bg-card">
        {notifications.map((notification) => {
          const Icon = ICONS[notification.type] ?? Bell;
          return (
            <li key={notification.id}>
              <button
                type="button"
                onClick={() => open(notification)}
                className={cn(
                  'flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-muted/50',
                  !notification.read && 'bg-primary-soft/40',
                )}
              >
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    notification.read ? 'bg-muted text-muted-foreground' : 'bg-primary-soft text-primary',
                  )}
                  aria-hidden="true"
                >
                  <Icon className="size-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className={cn('text-sm', !notification.read && 'font-semibold')}>
                      {notification.title}
                    </p>
                    <time
                      className="shrink-0 text-xs text-muted-foreground"
                      dateTime={notification.created_at}
                    >
                      {relativeTime(notification.created_at)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">{notification.message}</p>
                  {notification.link && (
                    <span className="mt-1 inline-block text-xs font-medium text-primary">
                      View details →
                    </span>
                  )}
                </div>

                {!notification.read && (
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
