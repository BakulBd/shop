'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Info, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

import { cn, slugify } from '@/lib/utils';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { saveProduct } from '@/lib/actions/vendor';
import { BUCKETS } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, FormField } from '@/components/ui/form-field';
import { ImageUploader, type UploadedImage } from '@/components/forms/image-uploader';
import { UnsavedBadge, useUnsavedChanges } from '@/components/forms/unsaved-changes';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { Category, Product, ProductImage, ProductVariant } from '@/types/database';

interface VariantDraft {
  id?: string;
  name: string;
  sku: string;
  price: string;
  stock_quantity: string;
  attributes: Record<string, string>;
  is_active: boolean;
}

interface ProductFormProps {
  shopId: string;
  categories: Category[];
  currency: CurrencyConfig;
  product?: Product & { images: ProductImage[]; variants: ProductVariant[] };
  moderationOn: boolean;
}

export function ProductForm({ shopId, categories, currency, product, moderationOn }: ProductFormProps) {
  const router = useRouter();
  const isEdit = Boolean(product);

  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  const [name, setName] = React.useState(product?.name ?? '');
  const [slug, setSlug] = React.useState(product?.slug ?? '');
  const [slugTouched, setSlugTouched] = React.useState(Boolean(product));
  const [categoryId, setCategoryId] = React.useState(product?.category_id ?? '');
  const [status, setStatus] = React.useState<'draft' | 'active' | 'archived'>(
    product?.status === 'active' || product?.status === 'archived' ? product.status : 'draft',
  );
  const [featured, setFeatured] = React.useState(product?.featured ?? false);
  const [trackInventory, setTrackInventory] = React.useState(product?.track_inventory ?? true);
  const [allowBackorder, setAllowBackorder] = React.useState(product?.allow_backorder ?? false);

  const [price, setPrice] = React.useState(String(product?.price ?? ''));
  const [compareAt, setCompareAt] = React.useState(
    product?.compare_at_price ? String(product.compare_at_price) : '',
  );
  const [costPrice, setCostPrice] = React.useState(
    product?.cost_price ? String(product.cost_price) : '',
  );

  const [images, setImages] = React.useState<UploadedImage[]>(
    product?.images.map((i) => ({
      image_url: i.image_url,
      storage_path: i.storage_path,
      alt_text: i.alt_text,
    })) ?? [],
  );

  const [tags, setTags] = React.useState<string[]>(product?.tags ?? []);
  const [tagInput, setTagInput] = React.useState('');

  const [specs, setSpecs] = React.useState<{ key: string; value: string }[]>(
    Object.entries(product?.attributes ?? {}).map(([key, value]) => ({ key, value: String(value) })),
  );

  const [variants, setVariants] = React.useState<VariantDraft[]>(
    product?.variants.map((v) => ({
      id: v.id,
      name: v.name,
      sku: v.sku ?? '',
      price: String(v.price),
      stock_quantity: String(v.stock_quantity),
      attributes: v.attributes ?? {},
      is_active: v.is_active,
    })) ?? [],
  );

  // Slug follows the name until the vendor edits it themselves.
  React.useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  /*
   * Track edits so a half-written product is never lost to a stray click.
   * The first run of the effect is mount rather than an edit, so it is skipped;
   * `saved` suppresses the flag again once a save has gone through.
   */
  const [dirty, setDirty] = React.useState(false);
  const mounted = React.useRef(false);
  const saved = React.useRef(false);

  const fingerprint = JSON.stringify([
    name, slug, categoryId, status, featured, trackInventory, allowBackorder,
    price, compareAt, costPrice, images, tags, specs, variants,
  ]);

  React.useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (saved.current) return;
    setDirty(true);
  }, [fingerprint]);

  useUnsavedChanges(dirty && !pending);

  const margin =
    price && costPrice && Number(price) > 0
      ? ((Number(price) - Number(costPrice)) / Number(price)) * 100
      : null;

  function addTag() {
    const value = tagInput.trim().toLowerCase();
    if (!value) return;
    if (tags.includes(value)) {
      setTagInput('');
      return;
    }
    if (tags.length >= 15) {
      toast.error('Up to 15 tags.');
      return;
    }
    setTags([...tags, value]);
    setTagInput('');
  }

  function addVariant() {
    setVariants([
      ...variants,
      {
        name: '',
        sku: '',
        price: price || '0',
        stock_quantity: '0',
        attributes: {},
        is_active: true,
      },
    ]);
  }

  function updateVariant(index: number, patch: Partial<VariantDraft>) {
    setVariants(variants.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);

    const payload = {
      name,
      slug: slug || undefined,
      category_id: categoryId || null,
      short_description: (formData.get('short_description') as string) || '',
      description: (formData.get('description') as string) || '',
      sku: (formData.get('sku') as string) || '',
      barcode: (formData.get('barcode') as string) || '',
      price: Number(price || 0),
      compare_at_price: compareAt ? Number(compareAt) : null,
      cost_price: costPrice ? Number(costPrice) : null,
      stock_quantity: Number((formData.get('stock_quantity') as string) || 0),
      low_stock_threshold: Number((formData.get('low_stock_threshold') as string) || 5),
      track_inventory: trackInventory,
      allow_backorder: allowBackorder,
      weight_grams: formData.get('weight_grams') ? Number(formData.get('weight_grams')) : null,
      status,
      featured,
      tags,
      attributes: Object.fromEntries(
        specs.filter((s) => s.key.trim() && s.value.trim()).map((s) => [s.key.trim(), s.value.trim()]),
      ),
      meta_title: (formData.get('meta_title') as string) || '',
      meta_description: (formData.get('meta_description') as string) || '',
      images,
      variants: variants
        .filter((v) => v.name.trim())
        .map((v) => ({
          id: v.id,
          name: v.name.trim(),
          sku: v.sku || '',
          price: Number(v.price || 0),
          stock_quantity: Number(v.stock_quantity || 0),
          attributes: v.attributes,
          is_active: v.is_active,
        })),
    };

    const result = await saveProduct(payload as never, product?.id);

    if (result.ok) {
      saved.current = true;
      setDirty(false);
      toast.success(result.message ?? 'Saved');
      router.push('/vendor/products');
      router.refresh();
      return;
    }

    setError(result.error);
    setFieldErrors(result.fieldErrors ?? {});
    setPending(false);
    // Errors are usually above the fold; make sure the user sees them.
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <FormError message={error} />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Basics</CardTitle>
              <CardDescription>What the product is and where it belongs.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField id="name" label="Product name" error={fieldErrors.name} required>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={200}
                  required
                  disabled={pending}
                  placeholder="Aurora Over-Ear Headphones"
                />
              </FormField>

              <FormField
                id="slug"
                label="Web address"
                error={fieldErrors.slug}
                hint={`/products/${slug || 'your-product'}`}
              >
                <Input
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugify(e.target.value));
                  }}
                  disabled={pending}
                />
              </FormField>

              <FormField
                id="short_description"
                label="Short description"
                error={fieldErrors.short_description}
                hint="One line shown under the product name and in search results."
              >
                <Input
                  name="short_description"
                  defaultValue={product?.short_description ?? ''}
                  maxLength={200}
                  disabled={pending}
                />
              </FormField>

              <FormField id="description" label="Full description" error={fieldErrors.description}>
                <Textarea
                  name="description"
                  defaultValue={product?.description ?? ''}
                  rows={8}
                  maxLength={8000}
                  disabled={pending}
                  placeholder="Materials, dimensions, what is in the box, care instructions…"
                />
              </FormField>

              <div>
                <Label htmlFor="category">Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId} disabled={pending}>
                  <SelectTrigger id="category" className="mt-1.5">
                    <SelectValue placeholder="Choose a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {'— '.repeat(category.depth)}
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Products without a category are harder for shoppers to filter to.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Images</CardTitle>
              <CardDescription>
                The first image is the one shoppers see in listings. Drag to reorder.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ImageUploader
                value={images}
                onChange={setImages}
                bucket={BUCKETS.product}
                folder={shopId}
                subfolder={product?.id ?? 'new'}
                max={10}
                disabled={pending}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Options &amp; variants</CardTitle>
              <CardDescription>
                Sizes, colours or materials. Each variant carries its own price and stock, and the
                product total is the sum of them.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {variants.length === 0 ? (
                <div className="rounded-lg border border-dashed p-5 text-center">
                  <p className="text-sm text-muted-foreground">
                    No variants — this product is sold as a single option.
                  </p>
                  <Button type="button" variant="outline" size="sm" className="mt-3" onClick={addVariant}>
                    <Plus className="size-4" /> Add a variant
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {variants.map((variant, index) => (
                    <div key={index} className="rounded-lg border p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium">Variant {index + 1}</p>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Switch
                              checked={variant.is_active}
                              onCheckedChange={(v) => updateVariant(index, { is_active: v })}
                              disabled={pending}
                            />
                            Active
                          </label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setVariants(variants.filter((_, i) => i !== index))}
                            disabled={pending}
                            aria-label={`Remove variant ${index + 1}`}
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div>
                          <Label htmlFor={`v-name-${index}`} className="text-xs">
                            Label
                          </Label>
                          <Input
                            id={`v-name-${index}`}
                            value={variant.name}
                            onChange={(e) => updateVariant(index, { name: e.target.value })}
                            placeholder="Medium / Sand"
                            className="mt-1 h-9"
                            disabled={pending}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`v-sku-${index}`} className="text-xs">
                            SKU
                          </Label>
                          <Input
                            id={`v-sku-${index}`}
                            value={variant.sku}
                            onChange={(e) => updateVariant(index, { sku: e.target.value })}
                            className="mt-1 h-9 font-mono"
                            disabled={pending}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`v-price-${index}`} className="text-xs">
                            Price ({currency.code})
                          </Label>
                          <Input
                            id={`v-price-${index}`}
                            type="number"
                            min={0}
                            step="0.01"
                            value={variant.price}
                            onChange={(e) => updateVariant(index, { price: e.target.value })}
                            className="no-spinner mt-1 h-9"
                            disabled={pending}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`v-stock-${index}`} className="text-xs">
                            Stock
                          </Label>
                          <Input
                            id={`v-stock-${index}`}
                            type="number"
                            min={0}
                            value={variant.stock_quantity}
                            onChange={(e) => updateVariant(index, { stock_quantity: e.target.value })}
                            className="no-spinner mt-1 h-9"
                            disabled={pending}
                          />
                        </div>
                      </div>

                      <VariantAttributes
                        attributes={variant.attributes}
                        onChange={(attributes) => updateVariant(index, { attributes })}
                        disabled={pending}
                      />
                    </div>
                  ))}

                  <Button type="button" variant="outline" size="sm" onClick={addVariant} disabled={pending}>
                    <Plus className="size-4" /> Add another variant
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Specifications</CardTitle>
              <CardDescription>Shown as a table on the product page.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {specs.map((spec, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    value={spec.key}
                    onChange={(e) =>
                      setSpecs(specs.map((s, i) => (i === index ? { ...s, key: e.target.value } : s)))
                    }
                    placeholder="Material"
                    className="h-9"
                    disabled={pending}
                    aria-label={`Specification ${index + 1} name`}
                  />
                  <Input
                    value={spec.value}
                    onChange={(e) =>
                      setSpecs(specs.map((s, i) => (i === index ? { ...s, value: e.target.value } : s)))
                    }
                    placeholder="100% cotton"
                    className="h-9"
                    disabled={pending}
                    aria-label={`Specification ${index + 1} value`}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setSpecs(specs.filter((_, i) => i !== index))}
                    disabled={pending}
                    aria-label="Remove specification"
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSpecs([...specs, { key: '', value: '' }])}
                disabled={pending}
              >
                <Plus className="size-4" /> Add specification
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Search engine listing</CardTitle>
              <CardDescription>
                Leave blank to use the product name and short description.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                id="meta_title"
                label="Meta title"
                error={fieldErrors.meta_title}
                hint="Around 60 characters works best."
              >
                <Input name="meta_title" defaultValue={product?.meta_title ?? ''} maxLength={70} disabled={pending} />
              </FormField>
              <FormField
                id="meta_description"
                label="Meta description"
                error={fieldErrors.meta_description}
                hint="Around 155 characters works best."
              >
                <Textarea
                  name="meta_description"
                  defaultValue={product?.meta_description ?? ''}
                  rows={2}
                  maxLength={180}
                  disabled={pending}
                />
              </FormField>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Publishing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="status">Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as typeof status)}
                  disabled={pending}
                >
                  <SelectTrigger id="status" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">Draft — only you can see it</SelectItem>
                    <SelectItem value="active">Active — live on the storefront</SelectItem>
                    <SelectItem value="archived">Archived — hidden, history kept</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {moderationOn && status === 'active' && (
                <p className="flex items-start gap-1.5 rounded-lg bg-warning/10 p-2.5 text-xs text-warning-foreground dark:text-warning">
                  <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                  Product moderation is on, so this will go to <strong>pending review</strong> until
                  an administrator approves it.
                </p>
              )}

              {product?.status === 'rejected' && product.rejection_reason && (
                <p className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">
                  Rejected: {product.rejection_reason}
                </p>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="featured">Feature this product</Label>
                  <p className="text-xs text-muted-foreground">Highlighted on your shop page.</p>
                </div>
                <Switch id="featured" checked={featured} onCheckedChange={setFeatured} disabled={pending} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pricing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField id="price" label={`Price (${currency.code})`} error={fieldErrors.price} required>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="no-spinner"
                  required
                  disabled={pending}
                />
              </FormField>

              <FormField
                id="compare_at_price"
                label="Compare-at price"
                error={fieldErrors.compare_at_price}
                hint="Shown struck through. Must be higher than the price."
              >
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={compareAt}
                  onChange={(e) => setCompareAt(e.target.value)}
                  className="no-spinner"
                  disabled={pending}
                />
              </FormField>

              <FormField
                id="cost_price"
                label="Cost price"
                error={fieldErrors.cost_price}
                hint="Private to you — never sent to shoppers."
              >
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  className="no-spinner"
                  disabled={pending}
                />
              </FormField>

              {margin !== null && (
                <div className="rounded-lg bg-muted/60 p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Margin</span>
                    <span className={cn('font-medium tabular-nums', margin < 0 && 'text-destructive')}>
                      {margin.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span className="text-muted-foreground">Profit per unit</span>
                    <span className="font-medium tabular-nums">
                      {formatMoney(Number(price) - Number(costPrice), currency)}
                    </span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Inventory</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="track_inventory">Track stock</Label>
                  <p className="text-xs text-muted-foreground">Turn off for made-to-order items.</p>
                </div>
                <Switch
                  id="track_inventory"
                  checked={trackInventory}
                  onCheckedChange={setTrackInventory}
                  disabled={pending}
                />
              </div>

              {trackInventory && (
                <>
                  <FormField
                    id="stock_quantity"
                    label="Stock on hand"
                    error={fieldErrors.stock_quantity}
                    hint={variants.length > 0 ? 'Calculated from your variants.' : undefined}
                  >
                    <Input
                      name="stock_quantity"
                      type="number"
                      min={0}
                      defaultValue={product?.stock_quantity ?? 0}
                      className="no-spinner"
                      disabled={pending || variants.length > 0}
                    />
                  </FormField>

                  <FormField
                    id="low_stock_threshold"
                    label="Low-stock alert at"
                    error={fieldErrors.low_stock_threshold}
                  >
                    <Input
                      name="low_stock_threshold"
                      type="number"
                      min={0}
                      defaultValue={product?.low_stock_threshold ?? 5}
                      className="no-spinner"
                      disabled={pending}
                    />
                  </FormField>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="allow_backorder">Allow backorders</Label>
                      <p className="text-xs text-muted-foreground">Keep selling past zero stock.</p>
                    </div>
                    <Switch
                      id="allow_backorder"
                      checked={allowBackorder}
                      onCheckedChange={setAllowBackorder}
                      disabled={pending}
                    />
                  </div>
                </>
              )}

              <Separator />

              <FormField id="sku" label="SKU" error={fieldErrors.sku}>
                <Input name="sku" defaultValue={product?.sku ?? ''} className="font-mono" disabled={pending} />
              </FormField>
              <FormField id="barcode" label="Barcode" error={fieldErrors.barcode}>
                <Input name="barcode" defaultValue={product?.barcode ?? ''} className="font-mono" disabled={pending} />
              </FormField>
              <FormField id="weight_grams" label="Weight (grams)" error={fieldErrors.weight_grams}>
                <Input
                  name="weight_grams"
                  type="number"
                  min={0}
                  defaultValue={product?.weight_grams ?? ''}
                  className="no-spinner"
                  disabled={pending}
                />
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tags</CardTitle>
              <CardDescription>Help shoppers find this in search.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex gap-2">
                <Input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="linen, summer, handmade"
                  className="h-9"
                  disabled={pending}
                  aria-label="Add a tag"
                />
                <Button type="button" variant="outline" size="sm" onClick={addTag} disabled={pending}>
                  Add
                </Button>
              </div>

              {tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <Badge key={tag} variant="muted" className="gap-1 pr-1">
                      {tag}
                      <button
                        type="button"
                        onClick={() => setTags(tags.filter((t) => t !== tag))}
                        className="rounded-full p-0.5 hover:bg-foreground/10"
                        aria-label={`Remove tag ${tag}`}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-5">
        <div className="mr-auto hidden sm:block">
          <UnsavedBadge dirty={dirty && !pending} />
        </div>
        <p className="hidden text-xs text-muted-foreground lg:block">
          <Sparkles className="mr-1 inline size-3.5" aria-hidden="true" />
          {images.length === 0
            ? 'Products with photos sell far more often.'
            : `${images.length} image${images.length === 1 ? '' : 's'} ready.`}
        </p>
        <Button type="button" variant="outline" asChild disabled={pending}>
          <Link href="/vendor/products">Cancel</Link>
        </Button>
        <Button type="submit" loading={pending} loadingText="Saving…">
          {isEdit ? 'Save changes' : 'Create product'}
        </Button>
      </div>
    </form>
  );
}

/** Key/value attributes on a single variant (Size: M, Colour: Sand). */
function VariantAttributes({
  attributes,
  onChange,
  disabled,
}: {
  attributes: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  disabled?: boolean;
}) {
  const entries = Object.entries(attributes);

  return (
    <div className="mt-3">
      <p className="text-xs font-medium text-muted-foreground">
        Option values — these become the pickable buttons on the product page
      </p>
      <div className="mt-2 space-y-2">
        {entries.map(([key, value], i) => (
          <div key={i} className="flex gap-2">
            <Input
              value={key}
              onChange={(e) => {
                const next = { ...attributes };
                delete next[key];
                next[e.target.value] = value;
                onChange(next);
              }}
              placeholder="Size"
              className="h-8 text-xs"
              disabled={disabled}
              aria-label="Option name"
            />
            <Input
              value={value}
              onChange={(e) => onChange({ ...attributes, [key]: e.target.value })}
              placeholder="Medium"
              className="h-8 text-xs"
              disabled={disabled}
              aria-label="Option value"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                const next = { ...attributes };
                delete next[key];
                onChange(next);
              }}
              disabled={disabled}
              aria-label="Remove option"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange({ ...attributes, '': '' })}
          disabled={disabled}
          className="h-7 text-xs"
        >
          <Plus className="size-3" /> Add option
        </Button>
      </div>
    </div>
  );
}
