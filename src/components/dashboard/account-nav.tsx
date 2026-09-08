'use client';

import {
  Bell, Coins, Heart, LayoutDashboard, MapPin, Package, Settings, ShieldCheck, Star, Undo2, User,
} from 'lucide-react';

import { DashboardShell, type NavGroup } from '@/components/dashboard/shell';

/**
 * The nav is built here, inside a Client Component, because icon components and
 * cell renderers are functions — React cannot serialise those across the
 * server/client boundary. Server layouts pass only plain values.
 */
export function AccountShell({
  name,
  unread,
  children,
}: {
  name?: string;
  unread?: number;
  children: React.ReactNode;
}) {
  const groups: NavGroup[] = [
    {
      items: [
        { href: '/account', label: 'Overview', icon: LayoutDashboard, exact: true },
        { href: '/account/orders', label: 'My orders', icon: Package },
        { href: '/account/returns', label: 'Returns', icon: Undo2 },
        { href: '/wishlist', label: 'Wishlist', icon: Heart },
        { href: '/account/reviews', label: 'Reviews', icon: Star },
        { href: '/account/rewards', label: 'Points & referrals', icon: Coins },
        { href: '/account/notifications', label: 'Notifications', icon: Bell, badge: unread },
      ],
    },
    {
      title: 'Settings',
      items: [
        { href: '/account/profile', label: 'Profile', icon: User },
        { href: '/account/addresses', label: 'Addresses', icon: MapPin },
        { href: '/account/settings', label: 'Security', icon: Settings },
        { href: '/account/privacy', label: 'Privacy & AI', icon: ShieldCheck },
      ],
    },
  ];

  return (
    <DashboardShell groups={groups} title="My account" subtitle={name}>
      {children}
    </DashboardShell>
  );
}
