'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Copy, MoreVertical, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { deleteVendorCoupon, saveVendorCoupon } from '@/lib/actions/vendor';
import { deleteCoupon, savePlatformCoupon } from '@/lib/actions/admin';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormError, FormField } from '@/components/ui/form-field';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { Coupon } from '@/types/database';

/**
 * Shared by the vendor and admin coupon screens.
 *
 * `scope` only decides which action to call — the database independently forces
 * a vendor's coupon onto their own shop, so a tampered client cannot create a
 * platform-wide discount.
 */
export function CouponManager({
  coupons,
  currency,
  scope,
}: {
  coupons: (Coupon & { shop?: { name: string } | null })[];
  currency: CurrencyConfig;
  scope: 'vendor' | 'admin';
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Coupon | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Coupon | null>(null);

  async function handleDelete() {
    if (!deleting) return;
    const result =
      scope === 'vendor' ? await deleteVendorCoupon(deleting.id) : await deleteCoupon(deleting.id);
    if (result.ok) {
      toast.success('Coupon deleted');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  const columns: Column<(typeof coupons)[number]>[] = [
    {
      key: 'code',
      header: 'Code',
      primary: true,
      cell: (coupon) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(coupon.code);
              toast.success(`${coupon.code} copied`);
            }}
            className="group inline-flex items-center gap-1.5 font-mono font-semibold hover:text-primary"
          >
            {coupon.code}
            <Copy className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
          {coupon.description && (
            <p className="line-clamp-1 text-xs text-muted-foreground">{coupon.description}</p>
          )}
          {scope === 'admin' && (
            <p className="text-xs text-muted-foreground">
              {coupon.shop ? coupon.shop.name : 'Platform-wide'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'discount',
      header: 'Discount',
      cell: (coupon) => (
        <span className="font-medium tabular-nums">
          {coupon.discount_type === 'percentage'
            ? `${coupon.discount_value}%`
            : formatMoney(coupon.discount_value, currency)}
          {coupon.maximum_discount ? (
            <span className="block text-xs font-normal text-muted-foreground">
              max {formatMoney(coupon.maximum_discount, currency)}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'conditions',
      header: 'Conditions',
      mobileHidden: true,
      cell: (coupon) => (
        <span className="text-xs text-muted-foreground">
          {coupon.minimum_order_amount > 0
            ? `Min ${formatMoney(coupon.minimum_order_amount, currency)}`
            : 'No minimum'}
          {' · '}
          {coupon.per_user_limit} per customer
        </span>
      ),
    },
    {
      key: 'usage',
      header: 'Used',
      align: 'right',
      cell: (coupon) => (
        <span className="tabular-nums">
          {coupon.used_count}
          {coupon.usage_limit ? ` / ${coupon.usage_limit}` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (coupon) => {
        const expired = coupon.expires_at && new Date(coupon.expires_at) < new Date();
        const exhausted = coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit;
        return (
          <div className="flex flex-wrap gap-1">
            <Badge
              variant={
                expired || exhausted || coupon.status !== 'active' ? 'muted' : 'success'
              }
            >
              {expired ? 'Expired' : exhausted ? 'Used up' : coupon.status === 'active' ? 'Active' : 'Disabled'}
            </Badge>
            {coupon.expires_at && !expired && (
              <span className="text-xs text-muted-foreground">
                until {formatDate(coupon.expires_at)}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> New coupon
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={coupons}
        rowKey={(c) => c.id}
        caption="Coupons"
        empty={
          <EmptyState
            icon={Tag}
            title="No coupons yet"
            description={
              scope === 'vendor'
                ? 'Create a discount code for your shop. Customers enter it at checkout and the database validates it — codes can never be reused past their limit or push a total below zero.'
                : 'Create a platform-wide discount code. Vendor coupons are managed by each vendor and always scoped to their own shop.'
            }
            action={{ label: 'Create a coupon', onClick: () => setCreating(true) }}
          />
        }
        actions={(coupon) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${coupon.code}`}>
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setEditing(coupon)}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => setDeleting(coupon)}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />

      <CouponDialog
        open={creating}
        onOpenChange={setCreating}
        scope={scope}
        currency={currency}
        onSaved={() => router.refresh()}
      />
      <CouponDialog
        key={editing?.id}
        coupon={editing ?? undefined}
        open={Boolean(editing)}
        onOpenChange={(v) => !v && setEditing(null)}
        scope={scope}
        currency={currency}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Delete ${deleting?.code}?`}
        description="Anyone who tries this code at checkout will be told it does not exist. Orders that already used it keep their discount."
        confirmLabel="Delete coupon"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}

function CouponDialog({
  coupon,
  open,
  onOpenChange,
  scope,
  currency,
  onSaved,
}: {
  coupon?: Coupon;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: 'vendor' | 'admin';
  currency: CurrencyConfig;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const [discountType, setDiscountType] = React.useState<'percentage' | 'fixed'>(
    coupon?.discount_type ?? 'percentage',
  );
  const [status, setStatus] = React.useState<'active' | 'inactive'>(coupon?.status ?? 'active');

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const payload = {
      code: String(formData.get('code') ?? ''),
      description: String(formData.get('description') ?? ''),
      discount_type: discountType,
      discount_value: Number(formData.get('discount_value') ?? 0),
      minimum_order_amount: Number(formData.get('minimum_order_amount') ?? 0),
      maximum_discount: formData.get('maximum_discount') ? Number(formData.get('maximum_discount')) : null,
      usage_limit: formData.get('usage_limit') ? Number(formData.get('usage_limit')) : null,
      per_user_limit: Number(formData.get('per_user_limit') ?? 1),
      starts_at: (formData.get('starts_at') as string) || undefined,
      expires_at: (formData.get('expires_at') as string) || null,
      status,
    };

    const result =
      scope === 'vendor'
        ? await saveVendorCoupon(payload, coupon?.id)
        : await savePlatformCoupon(payload, coupon?.id);

    if (result.ok) {
      toast.success(result.message ?? 'Coupon saved');
      onOpenChange(false);
      onSaved();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  const toDateInput = (value?: string | null) => (value ? value.slice(0, 10) : '');

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{coupon ? `Edit ${coupon.code}` : 'New coupon'}</DialogTitle>
          <DialogDescription>
            {scope === 'vendor'
              ? 'This coupon only discounts items from your shop, even inside a multi-shop basket.'
              : 'Platform coupons apply across every shop in the basket.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError message={error} />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="code" label="Code" error={fieldErrors.code} required>
              <Input
                name="code"
                defaultValue={coupon?.code}
                placeholder="SUMMER20"
                className="font-mono uppercase"
                maxLength={32}
                required
                disabled={pending || Boolean(coupon)}
              />
            </FormField>

            <div>
              <Label htmlFor="discount_type">Type</Label>
              <Select
                value={discountType}
                onValueChange={(v) => setDiscountType(v as typeof discountType)}
                disabled={pending}
              >
                <SelectTrigger id="discount_type" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">Percentage off</SelectItem>
                  <SelectItem value="fixed">Fixed amount off</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <FormField id="description" label="Description" error={fieldErrors.description}>
            <Textarea
              name="description"
              defaultValue={coupon?.description ?? ''}
              rows={2}
              maxLength={200}
              disabled={pending}
              placeholder="10% off your first order"
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="discount_value"
              label={discountType === 'percentage' ? 'Percentage off' : `Amount off (${currency.code})`}
              error={fieldErrors.discount_value}
              required
            >
              <Input
                name="discount_value"
                type="number"
                min={0.01}
                max={discountType === 'percentage' ? 100 : undefined}
                step="0.01"
                defaultValue={coupon?.discount_value}
                className="no-spinner"
                required
                disabled={pending}
              />
            </FormField>

            <FormField
              id="maximum_discount"
              label="Maximum discount"
              error={fieldErrors.maximum_discount}
              hint="Caps a percentage discount."
            >
              <Input
                name="maximum_discount"
                type="number"
                min={0}
                step="0.01"
                defaultValue={coupon?.maximum_discount ?? ''}
                className="no-spinner"
                disabled={pending}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="minimum_order_amount" label="Minimum spend" error={fieldErrors.minimum_order_amount}>
              <Input
                name="minimum_order_amount"
                type="number"
                min={0}
                step="0.01"
                defaultValue={coupon?.minimum_order_amount ?? 0}
                className="no-spinner"
                disabled={pending}
              />
            </FormField>
            <FormField id="usage_limit" label="Total uses" error={fieldErrors.usage_limit} hint="Blank = unlimited">
              <Input
                name="usage_limit"
                type="number"
                min={1}
                defaultValue={coupon?.usage_limit ?? ''}
                className="no-spinner"
                disabled={pending}
              />
            </FormField>
            <FormField id="per_user_limit" label="Per customer" error={fieldErrors.per_user_limit}>
              <Input
                name="per_user_limit"
                type="number"
                min={1}
                max={100}
                defaultValue={coupon?.per_user_limit ?? 1}
                className="no-spinner"
                disabled={pending}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="starts_at" label="Starts" error={fieldErrors.starts_at}>
              <Input
                name="starts_at"
                type="date"
                defaultValue={toDateInput(coupon?.starts_at)}
                disabled={pending}
              />
            </FormField>
            <FormField id="expires_at" label="Expires" error={fieldErrors.expires_at}>
              <Input
                name="expires_at"
                type="date"
                defaultValue={toDateInput(coupon?.expires_at)}
                disabled={pending}
              />
            </FormField>
            <div>
              <Label htmlFor="coupon_status">Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)} disabled={pending}>
                <SelectTrigger id="coupon_status" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingText="Saving…">
              {coupon ? 'Save changes' : 'Create coupon'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
