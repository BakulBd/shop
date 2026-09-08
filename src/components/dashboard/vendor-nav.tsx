'use client';

import {
  BarChart3, Boxes, FileUp, Flame, HelpCircle, LayoutDashboard, MessageSquare, Package, Settings, ShoppingCart,
  Sparkles, Store, Tag, Undo2, Users, Wallet,
} from 'lucide-react';

import { DashboardShell, type NavGroup } from '@/components/dashboard/shell';

export function VendorShell({
  shopName,
  shopStatus,
  pendingOrders,
  lowStock,
  openReturns,
  unansweredQuestions,
  children,
}: {
  shopName: string;
  shopStatus: string;
  pendingOrders?: number;
  lowStock?: number;
  openReturns?: number;
  unansweredQuestions?: number;
  children: React.ReactNode;
}) {
  const groups: NavGroup[] = [
    {
      items: [
        { href: '/vendor', label: 'Dashboard', icon: LayoutDashboard, exact: true },
        { href: '/vendor/orders', label: 'Orders', icon: ShoppingCart, badge: pendingOrders },
        { href: '/vendor/returns', label: 'Returns', icon: Undo2, badge: openReturns },
        { href: '/vendor/analytics', label: 'Analytics', icon: BarChart3 },
        { href: '/vendor/payouts', label: 'Earnings', icon: Wallet },
        { href: '/vendor/assistant', label: 'Shop assistant', icon: Sparkles },
      ],
    },
    {
      title: 'Catalogue',
      items: [
        { href: '/vendor/products', label: 'Products', icon: Package },
        { href: '/vendor/products/import', label: 'Import & export', icon: FileUp },
        { href: '/vendor/inventory', label: 'Inventory', icon: Boxes, badge: lowStock },
        { href: '/vendor/coupons', label: 'Coupons', icon: Tag },
        { href: '/vendor/flash-sales', label: 'Flash sales', icon: Flame },
      ],
    },
    {
      title: 'Shop',
      items: [
        { href: '/vendor/shop', label: 'Shop profile', icon: Store },
        { href: '/vendor/customers', label: 'Customers', icon: Users },
        { href: '/vendor/reviews', label: 'Reviews', icon: MessageSquare },
        { href: '/vendor/questions', label: 'Questions', icon: HelpCircle, badge: unansweredQuestions },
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
