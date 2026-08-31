'use client';

import Link from 'next/link';
import { Users } from 'lucide-react';

import { roleLabels } from '@/lib/auth/permissions';
import { formatDate, initials } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { UserActions } from '@/components/dashboard/user-actions';
import type { Profile } from '@/types/database';

export function UsersTable({
  users,
  isSuperAdmin,
  canWrite,
  query,
}: {
  users: Profile[];
  isSuperAdmin: boolean;
  canWrite: boolean;
  query?: string;
}) {
  const columns: Column<Profile>[] = [
    {
      key: 'user',
      header: 'User',
      primary: true,
      cell: (user) => (
        <div className="flex items-center gap-3">
          <Avatar className="size-8 shrink-0">
            {user.avatar_url && <AvatarImage src={user.avatar_url} alt="" />}
            <AvatarFallback>{initials(user.full_name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <Link href={`/admin/users/${user.id}`} className="block truncate font-medium hover:text-primary">
              {user.full_name ?? 'No name'}
            </Link>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      cell: (user) => (
        <Badge variant={user.role === 'customer' ? 'muted' : 'primarySoft'}>
          {roleLabels[user.role]}
        </Badge>
      ),
    },
    { key: 'status', header: 'Status', cell: (user) => <StatusBadge status={user.status} /> },
    {
      key: 'joined',
      header: 'Joined',
      align: 'right',
      mobileHidden: true,
      cell: (user) => <span className="text-muted-foreground">{formatDate(user.created_at)}</span>,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={users}
      rowKey={(u) => u.id}
      caption="Users"
      empty={
        <EmptyState
          icon={Users}
          title={query ? `No users match “${query}”` : 'No users found'}
          description={
            query
              ? 'Try part of a name or the full email address.'
              : 'Nobody matches this filter yet.'
          }
          action={{ label: 'Clear filters', href: '/admin/users' }}
        />
      }
      actions={(user) => <UserActions user={user} isSuperAdmin={isSuperAdmin} canWrite={canWrite} />}
    />
  );
}
