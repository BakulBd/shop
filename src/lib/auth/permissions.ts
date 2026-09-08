import type { AdminPermission, AppRole } from '@/types/database';

/** Every permission, grouped for the admin UI. */
export const permissionGroups: {
  group: string;
  description: string;
  permissions: { key: AdminPermission; label: string; description: string }[];
}[] = [
  {
    group: 'Users',
    description: 'Customer and staff accounts',
    permissions: [
      { key: 'users.read', label: 'View users', description: 'Browse accounts and their activity.' },
      { key: 'users.write', label: 'Manage users', description: 'Suspend, reactivate and edit accounts.' },
      { key: 'admins.manage', label: 'Manage admins', description: 'Super admin only. Grant and revoke permissions.' },
    ],
  },
  {
    group: 'Vendors & shops',
    description: 'Onboarding and shop lifecycle',
    permissions: [
      { key: 'shops.read', label: 'View shops', description: 'See shops and vendor applications.' },
      { key: 'shops.write', label: 'Edit shops', description: 'Edit shop profiles on a vendor’s behalf.' },
      { key: 'shops.approve', label: 'Approve vendors', description: 'Approve, reject and suspend shops.' },
    ],
  },
  {
    group: 'Catalogue',
    description: 'Products and categories',
    permissions: [
      { key: 'products.read', label: 'View all products', description: 'Including drafts and archived items.' },
      { key: 'products.write', label: 'Edit products', description: 'Edit or remove any vendor’s product.' },
      { key: 'products.moderate', label: 'Moderate products', description: 'Approve or reject submitted products.' },
      { key: 'categories.write', label: 'Manage categories', description: 'Create and reorder the category tree.' },
    ],
  },
  {
    group: 'Orders',
    description: 'Fulfilment and payments',
    permissions: [
      { key: 'orders.read', label: 'View all orders', description: 'Across every shop.' },
      { key: 'orders.write', label: 'Manage orders', description: 'Change status, cancel and refund.' },
    ],
  },
  {
    group: 'Marketing & community',
    description: 'Promotions, reviews and reports',
    permissions: [
      { key: 'coupons.write', label: 'Manage coupons', description: 'Create platform-wide discount codes.' },
      { key: 'banners.write', label: 'Manage banners', description: 'Edit homepage merchandising.' },
      { key: 'reviews.moderate', label: 'Moderate reviews', description: 'Approve, reject and remove reviews.' },
      { key: 'reports.read', label: 'View reports', description: 'Read abuse reports.' },
      { key: 'reports.write', label: 'Resolve reports', description: 'Action and close reports.' },
    ],
  },
  {
    group: 'Money',
    description: 'Vendor earnings and transfers',
    permissions: [
      { key: 'payouts.read', label: 'View payouts', description: 'What each shop is owed and what has been paid.' },
      { key: 'payouts.write', label: 'Settle payouts', description: 'Approve, decline and record transfers. Grant sparingly.' },
    ],
  },
  {
    group: 'Platform',
    description: 'Analytics, settings and audit',
    permissions: [
      { key: 'analytics.read', label: 'View analytics', description: 'Platform revenue and growth dashboards.' },
      { key: 'settings.write', label: 'Change settings', description: 'Currency, delivery, moderation and features.' },
      { key: 'audit_logs.read', label: 'Read audit log', description: 'Every privileged action taken.' },
    ],
  },
];

export const allPermissions: AdminPermission[] = permissionGroups.flatMap((g) =>
  g.permissions.map((p) => p.key),
);

export const permissionLabels: Record<AdminPermission, string> = Object.fromEntries(
  permissionGroups.flatMap((g) => g.permissions.map((p) => [p.key, p.label])),
) as Record<AdminPermission, string>;

/**
 * The authorization question, answered the same way everywhere in the UI.
 * The database asks it again independently — this only decides what to render.
 */
export function can(
  role: AppRole | undefined,
  granted: AdminPermission[] | undefined,
  permission: AdminPermission,
): boolean {
  if (role === 'super_admin') return true;
  if (role !== 'admin') return false;
  return granted?.includes(permission) ?? false;
}

export function canAny(
  role: AppRole | undefined,
  granted: AdminPermission[] | undefined,
  permissions: AdminPermission[],
): boolean {
  return permissions.some((p) => can(role, granted, p));
}

export const roleLabels: Record<AppRole, string> = {
  customer: 'Customer',
  vendor: 'Vendor',
  admin: 'Admin',
  super_admin: 'Super admin',
};

export const roleHome: Record<AppRole, string> = {
  customer: '/account',
  vendor: '/vendor',
  admin: '/admin',
  super_admin: '/admin',
};
