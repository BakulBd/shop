'use client';

import {
  BarChart3, Boxes, LayoutDashboard, MessageSquare, Package, Settings, ShoppingCart,
  Sparkles, Store, Tag, Undo2, Users,
} from 'lucide-react';

import { DashboardShell, type NavGroup } from '@/components/dashboard/shell';

export function VendorShell({
  shopName,
  shopStatus,
  pendingOrders,
  lowStock,
  openReturns,
  children,
}: {
  shopName: string;
  shopStatus: string;
  pendingOrders?: number;
  lowStock?: number;
  openReturns?: number;
  children: React.ReactNode;
}) {
  const groups: NavGroup[] = [
    {
      items: [
        { href: '/vendor', label: 'Dashboard', icon: LayoutDashboard, exact: true },
        { href: '/vendor/orders', label: 'Orders', icon: ShoppingCart, badge: pendingOrders },
        { href: '/vendor/returns', label: 'Returns', icon: Undo2, badge: openReturns },
        { href: '/vendor/analytics', label: 'Analytics', icon: BarChart3 },
        { href: '/vendor/assistant', label: 'Shop assistant', icon: Sparkles },
      ],
    },
    {
      title: 'Catalogue',
      items: [
        { href: '/vendor/products', label: 'Products', icon: Package },
        { href: '/vendor/inventory', label: 'Inventory', icon: Boxes, badge: lowStock },
        { href: '/vendor/coupons', label: 'Coupons', icon: Tag },
      ],
    },
    {
      title: 'Shop',
      items: [
        { href: '/vendor/shop', label: 'Shop profile', icon: Store },
        { href: '/vendor/customers', label: 'Customers', icon: Users },
        { href: '/vendor/reviews', label: 'Reviews', icon: MessageSquare },
        { href: '/vendor/settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  return (
    <DashboardShell
      groups={groups}
      title={shopName}
      subtitle={shopStatus === 'active' ? 'Live on the marketplace' : `Shop is ${shopStatus}`}
    >
      {children}
    </DashboardShell>
  );
}
