'use client';

import * as React from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Image as ImageIcon, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { formatDate } from '@/lib/utils';
import { deleteBanner, saveBanner } from '@/lib/actions/admin';
import { BUCKETS } from '@/lib/storage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormError, FormField } from '@/components/ui/form-field';
import { ImageUploader, type UploadedImage } from '@/components/forms/image-uploader';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { Banner } from '@/types/database';

const PLACEMENTS = [
  { value: 'home_hero', label: 'Homepage hero — the large panel at the top' },
  { value: 'home_secondary', label: 'Homepage vendor block — the "sell with us" panel' },
  { value: 'home_strip', label: 'Homepage strip — a thin promotional row' },
];

export function BannerManager({ banners }: { banners: Banner[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Banner | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Banner | null>(null);

  async function handleDelete() {
    if (!deleting) return;
    const result = await deleteBanner(deleting.id);
    if (result.ok) {
      toast.success('Banner deleted');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> New banner
        </Button>
      </div>

      {banners.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title="No banners"
          description="Banners control the homepage hero and promotional blocks. Without one, the homepage falls back to its built-in copy."
          action={{ label: 'Create the first banner', onClick: () => setCreating(true) }}
        />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {banners.map((banner) => (
            <li key={banner.id} className="overflow-hidden rounded-xl border bg-card">
              <div className="relative aspect-[16/6] bg-gradient-to-br from-primary/12 via-muted to-accent/10">
                {banner.image_url && (
                  <Image src={banner.image_url} alt="" fill sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover" />
                )}
              </div>

              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{banner.title}</p>
                    {banner.subtitle && (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{banner.subtitle}</p>
                    )}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${banner.title}`}>
                        <MoreVertical className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(banner)}>
                        <Pencil /> Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem destructive onSelect={() => setDeleting(banner)}>
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge variant="muted">
                    {PLACEMENTS.find((p) => p.value === banner.placement)?.value ?? banner.placement}
                  </Badge>
                  <Badge variant={banner.status === 'active' ? 'success' : 'muted'}>
                    {banner.status}
                  </Badge>
                  {banner.expires_at && (
                    <span className="text-xs text-muted-foreground">
                      until {formatDate(banner.expires_at)}
                    </span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <BannerDialog open={creating} onOpenChange={setCreating} onSaved={() => router.refresh()} />
      <BannerDialog
        key={editing?.id}
        banner={editing ?? undefined}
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
        title={`Delete “${deleting?.title}”?`}
        description="It disappears from the homepage immediately. If it was the only hero banner, the built-in copy takes over."
        confirmLabel="Delete banner"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}

function BannerDialog({
  banner,
  open,
  onOpenChange,
  onSaved,
}: {
  banner?: Banner;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const [placement, setPlacement] = React.useState(banner?.placement ?? 'home_hero');
  const [status, setStatus] = React.useState<'active' | 'inactive'>(banner?.status ?? 'active');
  const [image, setImage] = React.useState<UploadedImage[]>(
    banner?.image_url ? [{ image_url: banner.image_url }] : [],
  );

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const result = await saveBanner(
      {
        title: String(formData.get('title') ?? ''),
        subtitle: String(formData.get('subtitle') ?? ''),
        image_url: image[0]?.image_url ?? null,
        link: String(formData.get('link') ?? ''),
        cta_label: String(formData.get('cta_label') ?? ''),
        placement,
        sort_order: Number(formData.get('sort_order') ?? 0),
        status,
        starts_at: (formData.get('starts_at') as string) || null,
        expires_at: (formData.get('expires_at') as string) || null,
      },
      banner?.id,
    );

    if (result.ok) {
      toast.success(result.message ?? 'Banner saved');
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
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{banner ? 'Edit banner' : 'New banner'}</DialogTitle>
          <DialogDescription>
            Banners are how you change the homepage message without a deploy.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1 scrollbar-thin" noValidate>
          <FormError message={error} />

          <FormField id="banner-title" label="Headline" error={fieldErrors.title} required>
            <Input name="title" defaultValue={banner?.title} maxLength={120} required disabled={pending} />
          </FormField>

          <FormField id="banner-subtitle" label="Supporting text" error={fieldErrors.subtitle}>
            <Textarea name="subtitle" defaultValue={banner?.subtitle ?? ''} rows={2} maxLength={240} disabled={pending} />
          </FormField>

          <ImageUploader
            label="Image"
            value={image}
            onChange={setImage}
            bucket={BUCKETS.banner}
            folder="banners"
            single
            aspect="wide"
            disabled={pending}
            hint="Wide image, around 1600×600. Up to 5 MB."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="banner-cta" label="Button label" error={fieldErrors.cta_label}>
              <Input name="cta_label" defaultValue={banner?.cta_label ?? ''} maxLength={40} disabled={pending} placeholder="Shop the sale" />
            </FormField>
            <FormField id="banner-link" label="Button link" error={fieldErrors.link} hint="A path such as /products?on_sale=1">
              <Input name="link" defaultValue={banner?.link ?? ''} disabled={pending} placeholder="/products" />
            </FormField>
          </div>

          <div>
            <Label htmlFor="banner-placement">Placement</Label>
            <Select value={placement} onValueChange={setPlacement} disabled={pending}>
              <SelectTrigger id="banner-placement" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLACEMENTS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="banner-sort" label="Sort order" error={fieldErrors.sort_order}>
              <Input name="sort_order" type="number" min={0} defaultValue={banner?.sort_order ?? 0} className="no-spinner" disabled={pending} />
            </FormField>
            <FormField id="banner-start" label="Starts" error={fieldErrors.starts_at}>
              <Input name="starts_at" type="date" defaultValue={toDateInput(banner?.starts_at)} disabled={pending} />
            </FormField>
            <FormField id="banner-end" label="Ends" error={fieldErrors.expires_at}>
              <Input name="expires_at" type="date" defaultValue={toDateInput(banner?.expires_at)} disabled={pending} />
            </FormField>
          </div>

          <div>
            <Label htmlFor="banner-status">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)} disabled={pending}>
              <SelectTrigger id="banner-status" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Hidden</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingText="Saving…">
              {banner ? 'Save changes' : 'Create banner'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
