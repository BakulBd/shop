'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, MapPin, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { deleteAddress, saveAddress, setDefaultAddress } from '@/lib/actions/account';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormError, FormField } from '@/components/ui/form-field';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Address } from '@/types/database';

export function AddressManager({ addresses }: { addresses: Address[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Address | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Address | null>(null);

  async function handleDelete() {
    if (!deleting) return;
    const result = await deleteAddress(deleting.id);
    if (result.ok) {
      toast.success('Address removed');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  async function handleSetDefault(address: Address) {
    const result = await setDefaultAddress(address.id);
    if (result.ok) {
      toast.success('Default address updated');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Add address
        </Button>
      </div>

      {addresses.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="No saved addresses"
          description="Add a delivery address so checkout takes seconds next time. You can save as many as you like."
          action={{ label: 'Add your first address', onClick: () => setCreating(true) }}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((address) => (
            <li key={address.id} className="relative rounded-xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{address.full_name}</p>
                    {address.label && <Badge variant="muted">{address.label}</Badge>}
                    {address.is_default && <Badge variant="primarySoft">Default</Badge>}
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {[address.address_line, address.address_line_2, address.area, address.city, address.postal_code, address.country]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{address.phone}</p>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${address.full_name}`}>
                      <MoreVertical className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(address)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    {!address.is_default && (
                      <DropdownMenuItem onSelect={() => handleSetDefault(address)}>
                        <Check /> Make default
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem destructive onSelect={() => setDeleting(address)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AddressDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={() => router.refresh()}
      />
      <AddressDialog
        key={editing?.id}
        address={editing ?? undefined}
        open={Boolean(editing)}
        onOpenChange={(v) => !v && setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Delete this address?"
        description={
          <>
            {deleting?.full_name} — {deleting?.address_line}, {deleting?.city}. Orders already
            placed keep their own copy of the address, so your history is unaffected.
          </>
        }
        confirmLabel="Delete address"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}

function AddressDialog({
  address,
  open,
  onOpenChange,
  onSaved,
}: {
  address?: Address;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const [isDefault, setIsDefault] = React.useState(address?.is_default ?? false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    formData.set('is_default', isDefault ? 'true' : 'false');

    const result = await saveAddress(formData, address?.id);

    if (result.ok) {
      toast.success(result.message ?? 'Address saved');
      onOpenChange(false);
      onSaved();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{address ? 'Edit address' : 'New address'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-3.5" noValidate>
          <FormError message={error} />

          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField id="a-full_name" label="Recipient name" error={fieldErrors.full_name} required>
              <Input name="full_name" defaultValue={address?.full_name} autoComplete="name" required disabled={pending} />
            </FormField>
            <FormField id="a-phone" label="Phone" error={fieldErrors.phone} required>
              <Input name="phone" type="tel" defaultValue={address?.phone} autoComplete="tel" required disabled={pending} />
            </FormField>
          </div>

          <FormField id="a-address_line" label="Street address" error={fieldErrors.address_line} required>
            <Input name="address_line" defaultValue={address?.address_line} autoComplete="address-line1" required disabled={pending} />
          </FormField>

          <FormField id="a-address_line_2" label="Apartment, suite (optional)" error={fieldErrors.address_line_2}>
            <Input name="address_line_2" defaultValue={address?.address_line_2 ?? ''} autoComplete="address-line2" disabled={pending} />
          </FormField>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField id="a-area" label="Area" error={fieldErrors.area}>
              <Input name="area" defaultValue={address?.area ?? ''} disabled={pending} />
            </FormField>
            <FormField id="a-city" label="City" error={fieldErrors.city} required>
              <Input name="city" defaultValue={address?.city} autoComplete="address-level2" required disabled={pending} />
            </FormField>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <FormField id="a-postal_code" label="Postal code" error={fieldErrors.postal_code}>
              <Input name="postal_code" defaultValue={address?.postal_code ?? ''} autoComplete="postal-code" disabled={pending} />
            </FormField>
            <FormField id="a-country" label="Country" error={fieldErrors.country}>
              <Input name="country" defaultValue={address?.country ?? 'Bangladesh'} autoComplete="country-name" disabled={pending} />
            </FormField>
            <FormField id="a-label" label="Label" error={fieldErrors.label} hint="Home, Office…">
              <Input name="label" defaultValue={address?.label ?? ''} disabled={pending} />
            </FormField>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <Checkbox
              id="a-is_default"
              checked={isDefault}
              onCheckedChange={(v) => setIsDefault(v === true)}
              disabled={pending}
            />
            <Label htmlFor="a-is_default" className="font-normal">
              Use as my default delivery address
            </Label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingText="Saving…">
              {address ? 'Save changes' : 'Add address'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
