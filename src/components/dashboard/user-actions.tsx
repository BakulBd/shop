'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, Eye, MoreVertical, ShieldCheck, UserCheck } from 'lucide-react';
import { toast } from 'sonner';

import { setUserRole, setUserStatus } from '@/lib/actions/admin';
import { roleLabels } from '@/lib/auth/permissions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { AccountStatus, AppRole, Profile } from '@/types/database';

export function UserActions({
  user,
  isSuperAdmin,
  canWrite,
}: {
  user: Profile;
  isSuperAdmin: boolean;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [statusTarget, setStatusTarget] = React.useState<AccountStatus | null>(null);
  const [roleTarget, setRoleTarget] = React.useState<AppRole | null>(null);
  const [reason, setReason] = React.useState('');
  const [pending, setPending] = React.useState(false);

  async function applyStatus() {
    if (!statusTarget || pending) return;
    setPending(true);
    const result = await setUserStatus(user.id, statusTarget, reason.trim() || undefined);
    if (result.ok) {
      toast.success(result.message ?? 'Updated');
      setStatusTarget(null);
      setReason('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  async function applyRole() {
    if (!roleTarget || pending) return;
    setPending(true);
    const result = await setUserRole(user.id, roleTarget);
    if (result.ok) {
      toast.success(result.message ?? 'Role updated');
      setRoleTarget(null);
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.full_name ?? user.email}`}>
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem asChild>
            <Link href={`/admin/users/${user.id}`}>
              <Eye /> View profile
            </Link>
          </DropdownMenuItem>

          {canWrite && user.status === 'active' && (
            <DropdownMenuItem destructive onSelect={() => setStatusTarget('suspended')}>
              <Ban /> Suspend account
            </DropdownMenuItem>
          )}
          {canWrite && user.status !== 'active' && (
            <DropdownMenuItem onSelect={() => setStatusTarget('active')}>
              <UserCheck /> Reactivate account
            </DropdownMenuItem>
          )}

          {isSuperAdmin && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Change role</DropdownMenuLabel>
              {(['customer', 'vendor', 'admin', 'super_admin'] as AppRole[])
                .filter((role) => role !== user.role)
                .map((role) => (
                  <DropdownMenuItem key={role} onSelect={() => setRoleTarget(role)}>
                    <ShieldCheck /> Make {roleLabels[role].toLowerCase()}
                  </DropdownMenuItem>
                ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={Boolean(statusTarget)} onOpenChange={(v) => !pending && !v && setStatusTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {statusTarget === 'suspended' ? 'Suspend this account?' : 'Reactivate this account?'}
            </DialogTitle>
            <DialogDescription>
              {statusTarget === 'suspended'
                ? 'They can still browse, but cannot order, review or sell. If they own a shop, it is suspended too and its products leave the storefront.'
                : 'Full access is restored. Any shop they own stays suspended until you reactivate it separately.'}
            </DialogDescription>
          </DialogHeader>

          {statusTarget === 'suspended' && (
            <div>
              <Label htmlFor="suspend-reason">Reason (shown to the user)</Label>
              <Textarea
                id="suspend-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={300}
                className="mt-1.5"
                disabled={pending}
                placeholder="Repeated policy violations…"
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusTarget(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant={statusTarget === 'suspended' ? 'destructive' : 'default'}
              onClick={applyStatus}
              loading={pending}
              loadingText="Applying…"
            >
              {statusTarget === 'suspended' ? 'Suspend' : 'Reactivate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(roleTarget)} onOpenChange={(v) => !pending && !v && setRoleTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Change role to {roleTarget ? roleLabels[roleTarget].toLowerCase() : ''}?
            </DialogTitle>
            <DialogDescription>
              {roleTarget === 'super_admin'
                ? 'A super admin has every permission, including managing other admins and platform settings. Only grant this to people you fully trust.'
                : roleTarget === 'admin'
                  ? 'They get the admin dashboard but no permissions until you grant them from the Admin team page.'
                  : roleTarget === 'customer'
                    ? 'Any admin permissions are revoked. A shop they own is not deleted, but they lose access to the vendor dashboard.'
                    : 'They gain vendor access. A shop is only created through the application approval flow.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleTarget(null)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={applyRole} loading={pending} loadingText="Applying…">
              Change role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ShopStatusSelect({
  shopId,
  status,
  onChange,
  disabled,
}: {
  shopId: string;
  status: string;
  onChange: (shopId: string, status: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={status} onValueChange={(v) => onChange(shopId, v)} disabled={disabled}>
      <SelectTrigger className="h-8 w-36 text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="active">Active</SelectItem>
        <SelectItem value="suspended">Suspended</SelectItem>
        <SelectItem value="closed">Closed</SelectItem>
        <SelectItem value="pending">Pending</SelectItem>
      </SelectContent>
    </Select>
  );
}
