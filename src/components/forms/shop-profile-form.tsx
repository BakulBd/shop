'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { updateShopProfile } from '@/lib/actions/vendor';
import { BUCKETS } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, FormField } from '@/components/ui/form-field';
import { ImageUploader, type UploadedImage } from '@/components/forms/image-uploader';
import type { Shop } from '@/types/database';

export function ShopProfileForm({ shop }: { shop: Shop }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  const [logo, setLogo] = React.useState<UploadedImage[]>(
    shop.logo_url ? [{ image_url: shop.logo_url, storage_path: shop.logo_path }] : [],
  );
  const [banner, setBanner] = React.useState<UploadedImage[]>(
    shop.banner_url ? [{ image_url: shop.banner_url, storage_path: shop.banner_path }] : [],
  );

  const social = (shop.social_links ?? {}) as Record<string, string>;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    formData.set('logo_url', logo[0]?.image_url ?? '');
    formData.set('banner_url', banner[0]?.image_url ?? '');

    const links: Record<string, string> = {};
    for (const key of ['website', 'instagram', 'facebook']) {
      const value = String(formData.get(`social_${key}`) ?? '').trim();
      if (value) links[key] = value;
      formData.delete(`social_${key}`);
    }
    formData.set('social_links', JSON.stringify(links));

    const result = await updateShopProfile(null, formData);

    if (result.ok) {
      toast.success(result.message ?? 'Shop updated');
      router.refresh();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <FormError message={error} />

      <Card>
        <CardHeader>
          <CardTitle>Shop identity</CardTitle>
          <CardDescription>
            What shoppers see at <span className="font-mono">/shops/{shop.slug}</span>. The web
            address is fixed once your shop is created.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <FormField id="name" label="Shop name" error={fieldErrors.name} required>
            <Input name="name" defaultValue={shop.name} maxLength={120} required disabled={pending} />
          </FormField>

          <FormField
            id="description"
            label="About your shop"
            error={fieldErrors.description}
            hint="Shown at the top of your shop page and in search results."
          >
            <Textarea
              name="description"
              defaultValue={shop.description ?? ''}
              rows={4}
              maxLength={2000}
              disabled={pending}
            />
          </FormField>

          <div className="grid gap-6 sm:grid-cols-2">
            <ImageUploader
              label="Logo"
              value={logo}
              onChange={setLogo}
              bucket={BUCKETS.shop}
              folder={shop.id}
              subfolder="logo"
              single
              disabled={pending}
              hint="Square works best. Up to 5 MB."
            />
            <ImageUploader
              label="Banner"
              value={banner}
              onChange={setBanner}
              bucket={BUCKETS.shop}
              folder={shop.id}
              subfolder="banner"
              single
              aspect="wide"
              disabled={pending}
              hint="Wide image, around 1600×400."
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contact &amp; location</CardTitle>
          <CardDescription>Shown publicly on your shop page.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="email" label="Contact email" error={fieldErrors.email}>
              <Input name="email" type="email" defaultValue={shop.email ?? ''} disabled={pending} />
            </FormField>
            <FormField id="phone" label="Contact phone" error={fieldErrors.phone}>
              <Input name="phone" type="tel" defaultValue={shop.phone ?? ''} disabled={pending} />
            </FormField>
          </div>

          <FormField id="address" label="Address" error={fieldErrors.address}>
            <Input name="address" defaultValue={shop.address ?? ''} disabled={pending} />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="city" label="City" error={fieldErrors.city}>
              <Input name="city" defaultValue={shop.city ?? ''} disabled={pending} />
            </FormField>
            <FormField id="country" label="Country" error={fieldErrors.country}>
              <Input name="country" defaultValue={shop.country ?? 'Bangladesh'} disabled={pending} />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Links</CardTitle>
          <CardDescription>Optional. Full URLs, including https://</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField id="social_website" label="Website">
            <Input name="social_website" type="url" defaultValue={social.website ?? ''} placeholder="https://" disabled={pending} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="social_instagram" label="Instagram">
              <Input name="social_instagram" type="url" defaultValue={social.instagram ?? ''} placeholder="https://instagram.com/…" disabled={pending} />
            </FormField>
            <FormField id="social_facebook" label="Facebook">
              <Input name="social_facebook" type="url" defaultValue={social.facebook ?? ''} placeholder="https://facebook.com/…" disabled={pending} />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" size="lg" loading={pending} loadingText="Saving…">
          Save shop profile
        </Button>
      </div>
    </form>
  );
}
