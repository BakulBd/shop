'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Save } from 'lucide-react';
import { toast } from 'sonner';

import { updateSettings } from '@/lib/actions/admin';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FormError, FormField } from '@/components/ui/form-field';
import { UnsavedBadge, useUnsavedChanges } from '@/components/forms/unsaved-changes';
import type { PlatformSettings } from '@/lib/config/settings';

/**
 * Platform settings.
 *
 * Everything here is business configuration, deliberately kept out of the source
 * code: delivery fees, moderation toggles and feature flags all take effect
 * immediately, including inside the checkout RPC that reads the same rows.
 */
export function SettingsForm({ settings }: { settings: PlatformSettings }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  const [toggles, setToggles] = React.useState({
    tax_enabled: settings.tax.enabled,
    tax_inclusive: settings.tax.inclusive,
    product_approval_required: settings.moderation.product_approval_required,
    review_approval_required: settings.moderation.review_approval_required,
    vendor_approval_required: settings.moderation.vendor_approval_required,
    customer_open: settings.registration.customer_open,
    vendor_open: settings.registration.vendor_open,
    require_email_verification: settings.registration.require_email_verification,
    wishlist: settings.features.wishlist,
    reviews: settings.features.reviews,
    coupons: settings.features.coupons,
    vendor_coupons: settings.features.vendor_coupons,
    dark_mode: settings.features.dark_mode,
    maintenance_enabled: settings.maintenance.enabled,
  });

  const [dirty, setDirty] = React.useState(false);
  useUnsavedChanges(dirty && !pending);

  const setToggle = (key: keyof typeof toggles) => (value: boolean) => {
    setDirty(true);
    setToggles((prev) => ({ ...prev, [key]: value }));
  };

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const f = new FormData(event.currentTarget);
    const num = (key: string, fallback: number) => {
      const value = Number(f.get(key));
      return Number.isFinite(value) ? value : fallback;
    };

    const result = await updateSettings({
      site: {
        name: String(f.get('site_name') ?? ''),
        tagline: String(f.get('site_tagline') ?? ''),
        contact_email: String(f.get('site_email') ?? ''),
        contact_phone: String(f.get('site_phone') ?? ''),
      },
      currency: {
        code: String(f.get('currency_code') ?? 'BDT'),
        symbol: String(f.get('currency_symbol') ?? '৳'),
        locale: String(f.get('currency_locale') ?? 'en-BD'),
        decimals: num('currency_decimals', 0),
      },
      delivery: {
        flat_fee: num('delivery_flat', 0),
        free_over: num('delivery_free_over', 0),
        per_shop_fee: num('delivery_per_shop', 0),
        estimated_days: num('delivery_days', 3),
      },
      tax: {
        enabled: toggles.tax_enabled,
        rate: num('tax_rate', 0),
        inclusive: toggles.tax_inclusive,
      },
      moderation: {
        product_approval_required: toggles.product_approval_required,
        review_approval_required: toggles.review_approval_required,
        vendor_approval_required: toggles.vendor_approval_required,
      },
      registration: {
        customer_open: toggles.customer_open,
        vendor_open: toggles.vendor_open,
        require_email_verification: toggles.require_email_verification,
      },
      features: {
        wishlist: toggles.wishlist,
        reviews: toggles.reviews,
        coupons: toggles.coupons,
        vendor_coupons: toggles.vendor_coupons,
        dark_mode: toggles.dark_mode,
      },
      maintenance: {
        enabled: toggles.maintenance_enabled,
        message: String(f.get('maintenance_message') ?? ''),
      },
    });

    if (result.ok) {
      setDirty(false);
      toast.success(result.message ?? 'Settings saved');
      router.refresh();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setPending(false);
  }

  function Toggle({
    id,
    label,
    description,
    value,
    onChange,
  }: {
    id: string;
    label: string;
    description: string;
    value: boolean;
    onChange: (v: boolean) => void;
  }) {
    return (
      <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
        <div className="min-w-0">
          <Label htmlFor={id}>{label}</Label>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
        <Switch id={id} checked={value} onCheckedChange={onChange} disabled={pending} />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate>
      <FormError message={error} />

      <Tabs defaultValue="general" className="mt-4">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="commerce">Commerce</TabsTrigger>
          <TabsTrigger value="moderation">Moderation</TabsTrigger>
          <TabsTrigger value="features">Features</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Site identity</CardTitle>
              <CardDescription>
                Shown in the header, footer, emails and page titles. The domain itself comes from
                the <code className="font-mono text-xs">NEXT_PUBLIC_SITE_URL</code> environment
                variable.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="site_name" label="Site name" error={fieldErrors['site.name']} required>
                  <Input name="site_name" defaultValue={settings.site.name} maxLength={60} required disabled={pending} />
                </FormField>
                <FormField id="site_tagline" label="Tagline" error={fieldErrors['site.tagline']}>
                  <Input name="site_tagline" defaultValue={settings.site.tagline} maxLength={160} disabled={pending} />
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="site_email" label="Contact email" error={fieldErrors['site.contact_email']} required>
                  <Input name="site_email" type="email" defaultValue={settings.site.contact_email} required disabled={pending} />
                </FormField>
                <FormField id="site_phone" label="Contact phone" error={fieldErrors['site.contact_phone']}>
                  <Input name="site_phone" defaultValue={settings.site.contact_phone} maxLength={32} disabled={pending} />
                </FormField>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Currency</CardTitle>
              <CardDescription>
                Every price in the application formats through these values — there is no hard-coded
                currency anywhere in the code.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-4">
                <FormField id="currency_code" label="Code" error={fieldErrors['currency.code']} required>
                  <Input name="currency_code" defaultValue={settings.currency.code} maxLength={3} className="uppercase" required disabled={pending} />
                </FormField>
                <FormField id="currency_symbol" label="Symbol" error={fieldErrors['currency.symbol']} required>
                  <Input name="currency_symbol" defaultValue={settings.currency.symbol} maxLength={4} required disabled={pending} />
                </FormField>
                <FormField id="currency_locale" label="Locale" error={fieldErrors['currency.locale']} hint="en-BD, en-US…" required>
                  <Input name="currency_locale" defaultValue={settings.currency.locale} required disabled={pending} />
                </FormField>
                <FormField id="currency_decimals" label="Decimals" error={fieldErrors['currency.decimals']}>
                  <Input name="currency_decimals" type="number" min={0} max={4} defaultValue={settings.currency.decimals} className="no-spinner" disabled={pending} />
                </FormField>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Maintenance mode</CardTitle>
              <CardDescription>
                Shows a banner across the storefront. It does not block access — use shop suspension
                for that.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Toggle
                id="maintenance_enabled"
                label="Show the maintenance banner"
                description="Visible to everyone, including signed-out visitors."
                value={toggles.maintenance_enabled}
                onChange={setToggle('maintenance_enabled')}
              />
              <FormField id="maintenance_message" label="Message" error={fieldErrors['maintenance.message']}>
                <Textarea
                  name="maintenance_message"
                  defaultValue={settings.maintenance.message}
                  rows={2}
                  maxLength={300}
                  disabled={pending}
                />
              </FormField>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="commerce" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Delivery</CardTitle>
              <CardDescription>
                Applied by <code className="font-mono text-xs">place_order()</code> at checkout —
                the browser never calculates the fee.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField id="delivery_flat" label="Base fee" error={fieldErrors['delivery.flat_fee']}>
                  <Input name="delivery_flat" type="number" min={0} step="0.01" defaultValue={settings.delivery.flat_fee} className="no-spinner" disabled={pending} />
                </FormField>
                <FormField
                  id="delivery_free_over"
                  label="Free over"
                  error={fieldErrors['delivery.free_over']}
                  hint="0 disables free delivery."
                >
                  <Input name="delivery_free_over" type="number" min={0} step="0.01" defaultValue={settings.delivery.free_over} className="no-spinner" disabled={pending} />
                </FormField>
                <FormField
                  id="delivery_per_shop"
                  label="Extra per shop"
                  error={fieldErrors['delivery.per_shop_fee']}
                  hint="Charged for each shop beyond the first."
                >
                  <Input name="delivery_per_shop" type="number" min={0} step="0.01" defaultValue={settings.delivery.per_shop_fee} className="no-spinner" disabled={pending} />
                </FormField>
                <FormField id="delivery_days" label="Estimated days" error={fieldErrors['delivery.estimated_days']}>
                  <Input name="delivery_days" type="number" min={0} max={60} defaultValue={settings.delivery.estimated_days} className="no-spinner" disabled={pending} />
                </FormField>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tax</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Toggle
                id="tax_enabled"
                label="Charge tax at checkout"
                description="Applied to the discounted subtotal."
                value={toggles.tax_enabled}
                onChange={setToggle('tax_enabled')}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="tax_rate" label="Rate (%)" error={fieldErrors['tax.rate']}>
                  <Input name="tax_rate" type="number" min={0} max={100} step="0.01" defaultValue={settings.tax.rate} className="no-spinner" disabled={pending || !toggles.tax_enabled} />
                </FormField>
                <Toggle
                  id="tax_inclusive"
                  label="Prices include tax"
                  description="Display only; totals are unchanged."
                  value={toggles.tax_inclusive}
                  onChange={setToggle('tax_inclusive')}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Registration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Toggle
                id="customer_open"
                label="Allow new customer accounts"
                description="Turning this off stops all new signups."
                value={toggles.customer_open}
                onChange={setToggle('customer_open')}
              />
              <Toggle
                id="vendor_open"
                label="Accept vendor applications"
                description="The form stays visible but submissions are paused."
                value={toggles.vendor_open}
                onChange={setToggle('vendor_open')}
              />
              <Toggle
                id="require_email_verification"
                label="Require email verification"
                description="Must also be enabled in your Supabase Auth settings."
                value={toggles.require_email_verification}
                onChange={setToggle('require_email_verification')}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="moderation" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Moderation</CardTitle>
              <CardDescription>
                These toggles change database behaviour: with product approval on, a trigger routes
                new and edited products to pending review automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Toggle
                id="product_approval_required"
                label="Review products before publishing"
                description="New and edited products go to pending review instead of going live."
                value={toggles.product_approval_required}
                onChange={setToggle('product_approval_required')}
              />
              <Toggle
                id="review_approval_required"
                label="Review customer reviews before publishing"
                description="Reviews wait in the moderation queue instead of appearing immediately."
                value={toggles.review_approval_required}
                onChange={setToggle('review_approval_required')}
              />
              <Toggle
                id="vendor_approval_required"
                label="Require approval for new vendors"
                description="Strongly recommended. Turning this off is not the same as auto-approving — applications still need a decision."
                value={toggles.vendor_approval_required}
                onChange={setToggle('vendor_approval_required')}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="features" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Feature toggles</CardTitle>
              <CardDescription>Switch parts of the marketplace on or off.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Toggle
                id="feature_wishlist"
                label="Wishlists"
                description="Customers can save products and get price-drop alerts."
                value={toggles.wishlist}
                onChange={setToggle('wishlist')}
              />
              <Toggle
                id="feature_reviews"
                label="Product reviews"
                description="Only buyers of a delivered order can post one."
                value={toggles.reviews}
                onChange={setToggle('reviews')}
              />
              <Toggle
                id="feature_coupons"
                label="Coupons"
                description="Discount codes at checkout."
                value={toggles.coupons}
                onChange={setToggle('coupons')}
              />
              <Toggle
                id="feature_vendor_coupons"
                label="Vendor-created coupons"
                description="Lets vendors create codes scoped to their own shop."
                value={toggles.vendor_coupons}
                onChange={setToggle('vendor_coupons')}
              />
              <Toggle
                id="feature_dark_mode"
                label="Dark mode"
                description="Offer the light / dark / system theme switcher."
                value={toggles.dark_mode}
                onChange={setToggle('dark_mode')}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="sticky bottom-0 mt-6 flex items-center justify-end gap-3 border-t bg-background/95 py-3 backdrop-blur">
        <div className="mr-auto flex items-center gap-3">
          <UnsavedBadge dirty={dirty && !pending} />
          <p className="hidden text-xs text-muted-foreground sm:block">
            Changes apply immediately across the storefront and checkout.
          </p>
        </div>
        <Button type="submit" size="lg" loading={pending} loadingText="Saving…">
          <Save className="size-4" /> Save settings
        </Button>
      </div>
    </form>
  );
}
