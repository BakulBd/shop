'use client';

import {
  BarChart3, FileText, Flag, Flame, HeartPulse, Image as ImageIcon, LayoutDashboard,
  LayoutGrid, MessageSquare, Package, Settings, ShieldCheck, ShoppingCart, Sparkles,
  Store, Tag, Undo2, UserCheck, Users, Wallet,
} from 'lucide-react';

import { DashboardShell, type NavGroup } from '@/components/dashboard/shell';
import { can } from '@/lib/auth/permissions';
import type { AdminPermission, AppRole } from '@/types/database';

/**
 * The admin sidebar only shows what this admin can actually use.
 *
 * This is presentation only — every page re-checks with requireAdmin(), and
 * each RPC checks has_permission() again inside the database.
 */
export function AdminShell({
  role,
  permissions,
  queues,
  children,
}: {
  role: AppRole;
  permissions: AdminPermission[];
  queues?: {
    applications?: number;
    products?: number;
    reviews?: number;
    reports?: number;
    returns?: number;
    payouts?: number;
    orders?: number;
  };
  children: React.ReactNode;
}) {
  const allow = (permission: AdminPermission) => can(role, permissions, permission);

  const groups: NavGroup[] = [
    {
      items: [
        { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
        ...(allow('analytics.read')
          ? [
              { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
              { href: '/admin/copilot', label: 'Copilot', icon: Sparkles },
              { href: '/admin/health', label: 'System health', icon: HeartPulse },
            ]
          : []),
      ],
    },
    {
      title: 'Marketplace',
      items: [
        ...(allow('shops.read')
          ? [
              {
                href: '/admin/applications',
                label: 'Applications',
                icon: UserCheck,
                badge: queues?.applications,
              },
              { href: '/admin/shops', label: 'Shops', icon: Store },
            ]
          : []),
        ...(allow('products.read')
          ? [{ href: '/admin/products', label: 'Products', icon: Package, badge: queues?.products }]
          : []),
        ...(allow('categories.write')
          ? [{ href: '/admin/categories', label: 'Categories', icon: LayoutGrid }]
          : []),
        ...(allow('orders.read')
          ? [{ href: '/admin/orders', label: 'Orders', icon: ShoppingCart, badge: queues?.orders },
             { href: '/admin/returns', label: 'Returns', icon: Undo2, badge: queues?.returns }]
          : []),
      ],
    },
    {
      title: 'People & content',
      items: [
        ...(allow('users.read') ? [{ href: '/admin/users', label: 'Users', icon: Users }] : []),
        ...(allow('admins.manage')
          ? [{ href: '/admin/admins', label: 'Admin team', icon: ShieldCheck }]
          : []),
        ...(allow('reviews.moderate')
          ? [{ href: '/admin/reviews', label: 'Reviews', icon: MessageSquare, badge: queues?.reviews }]
          : []),
        ...(allow('reports.read')
          ? [{ href: '/admin/reports', label: 'Reports', icon: Flag, badge: queues?.reports }]
          : []),
      ],
    },
    {
      title: 'Merchandising',
      items: [
        ...(allow('coupons.write')
          ? [{ href: '/admin/coupons', label: 'Coupons', icon: Tag },
             { href: '/admin/flash-sales', label: 'Flash sales', icon: Flame }]
          : []),
        ...(allow('payouts.read')
          ? [{ href: '/admin/payouts', label: 'Payouts', icon: Wallet, badge: queues?.payouts }]
          : []),
        ...(allow('banners.write')
          ? [{ href: '/admin/banners', label: 'Banners', icon: ImageIcon }]
          : []),
      ],
    },
    {
      title: 'Platform',
      items: [
        ...(allow('settings.write')
          ? [{ href: '/admin/settings', label: 'Settings', icon: Settings }]
          : []),
        ...(allow('audit_logs.read')
          ? [{ href: '/admin/audit', label: 'Audit log', icon: FileText }]
          : []),
      ],
    },
  ].filter((group) => group.items.length > 0);

  return (
    <DashboardShell
      groups={groups}
      title="Administration"
      subtitle={role === 'super_admin' ? 'Super admin — full access' : `Admin · ${permissions.length} permissions`}
    >
      {children}
    </DashboardShell>
  );
}
