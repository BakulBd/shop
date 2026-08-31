'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { permissionGroups } from '@/lib/auth/permissions';
import { setAdminPermissions } from '@/lib/actions/admin';
import { initials } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import type { AdminPermission, Profile } from '@/types/database';

type AdminRow = Profile & { permissions: AdminPermission[] };

export function AdminTeam({ admins, currentUserId }: { admins: AdminRow[]; currentUserId: string }) {
  const [editing, setEditing] = React.useState<AdminRow | null>(null);

  return (
    <>
      <ul className="space-y-3">
        {admins.map((admin) => (
          <li key={admin.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar className="size-10">
                  {admin.avatar_url && <AvatarImage src={admin.avatar_url} alt="" />}
                  <AvatarFallback>{initials(admin.full_name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {admin.full_name ?? 'No name'}
                    {admin.id === currentUserId && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{admin.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge variant={admin.role === 'super_admin' ? 'default' : 'primarySoft'}>
                  {admin.role === 'super_admin' ? 'Super admin' : 'Admin'}
                </Badge>
                {admin.role === 'admin' && (
                  <Button size="sm" variant="outline" onClick={() => setEditing(admin)}>
                    <ShieldCheck className="size-4" /> Permissions
                  </Button>
                )}
              </div>
            </div>

            <Separator className="my-3" />

            {admin.role === 'super_admin' ? (
              <p className="text-sm text-muted-foreground">
                Holds every permission implicitly, including managing other admins and platform
                settings.
              </p>
            ) : admin.permissions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No permissions granted. They can open the admin area but every section is hidden and
                every action is refused by the database.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {admin.permissions.map((permission) => (
                  <Badge key={permission} variant="muted" className="font-mono text-[11px]">
                    {permission}
                  </Badge>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      {editing && (
        <PermissionDialog
          key={editing.id}
          admin={editing}
          open
          onOpenChange={(v) => !v && setEditing(null)}
        />
      )}
    </>
  );
}

function PermissionDialog({
  admin,
  open,
  onOpenChange,
}: {
  admin: AdminRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<AdminPermission>>(new Set(admin.permissions));
  const [pending, setPending] = React.useState(false);

  function toggle(permission: AdminPermission) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });
  }

  function toggleGroup(permissions: AdminPermission[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const permission of permissions) {
        if (on) next.add(permission);
        else next.delete(permission);
      }
      return next;
    });
  }

  async function save() {
    if (pending) return;
    setPending(true);
    const result = await setAdminPermissions(admin.id, [...selected]);
    if (result.ok) {
      toast.success(result.message ?? 'Permissions updated');
      onOpenChange(false);
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Permissions for {admin.full_name ?? admin.email}</DialogTitle>
          <DialogDescription>
            Grant only what this person needs. Every permission is checked again inside the database,
            so an ungranted action is refused even if they reach the endpoint directly.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55dvh] space-y-5 overflow-y-auto pr-1 scrollbar-thin">
          {permissionGroups.map((group) => {
            const keys = group.permissions.map((p) => p.key);
            const allOn = keys.every((k) => selected.has(k));
            return (
              <div key={group.group}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">{group.group}</p>
                    <p className="text-xs text-muted-foreground">{group.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleGroup(keys, !allOn)}
                    className="shrink-0 text-xs font-medium text-primary hover:underline"
                  >
                    {allOn ? 'Clear group' : 'Select all'}
                  </button>
                </div>

                <ul className="mt-2 space-y-2">
                  {group.permissions.map((permission) => (
                    <li key={permission.key} className="flex items-start gap-2.5 rounded-lg border p-3">
                      <Checkbox
                        id={`perm-${permission.key}`}
                        checked={selected.has(permission.key)}
                        onCheckedChange={() => toggle(permission.key)}
                        disabled={pending || permission.key === 'admins.manage'}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <Label htmlFor={`perm-${permission.key}`} className="font-medium">
                          {permission.label}
                        </Label>
                        <p className="mt-0.5 text-xs text-muted-foreground">{permission.description}</p>
                        <code className="mt-1 block text-[11px] text-muted-foreground">
                          {permission.key}
                        </code>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <p className="mr-auto text-sm text-muted-foreground">
            {selected.size} permission{selected.size === 1 ? '' : 's'} selected
          </p>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} loading={pending} loadingText="Saving…">
            <Check className="size-4" /> Save permissions
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
