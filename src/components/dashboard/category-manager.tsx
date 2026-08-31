'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Icons from 'lucide-react';
import {
  ChevronDown, ChevronRight, ExternalLink, Eye, EyeOff, LayoutGrid,
  MoreVertical, Pencil, Plus, Search, Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn, slugify } from '@/lib/utils';
import { deleteCategory, reorderCategories, saveCategory } from '@/lib/actions/admin';
import { BUCKETS } from '@/lib/storage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormError, FormField } from '@/components/ui/form-field';
import { ImageUploader, type UploadedImage } from '@/components/forms/image-uploader';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { Category } from '@/types/database';

type Row = Category & { product_count: number };

interface TreeNode extends Row {
  children: TreeNode[];
}

/** A curated set of Lucide icons that read well at category size. */
const ICON_CHOICES = [
  'Smartphone', 'Laptop', 'Headphones', 'Watch', 'Camera', 'Gamepad2',
  'Shirt', 'Footprints', 'ShoppingBag', 'Gem', 'Glasses', 'Baby',
  'Sofa', 'Lamp', 'Utensils', 'CookingPot', 'Bed', 'Flower2',
  'Sparkles', 'Heart', 'Pill', 'Dumbbell', 'Bike', 'Tent',
  'BookOpen', 'PenTool', 'Palette', 'Music', 'Car', 'Wrench',
  'ShoppingBasket', 'Apple', 'Coffee', 'Cake', 'Dog', 'Package',
];

function CategoryIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon = (name && (Icons as unknown as Record<string, Icons.LucideIcon>)[name]) || Icons.Tag;
  return <Icon className={className} aria-hidden="true" />;
}

export function CategoryManager({ categories }: { categories: Row[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Row | null>(null);
  const [creating, setCreating] = React.useState<{ parentId: string | null } | null>(null);
  const [deleting, setDeleting] = React.useState<Row | null>(null);
  const [query, setQuery] = React.useState('');
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(categories.filter((c) => c.depth === 0).map((c) => c.id)),
  );

  const tree = React.useMemo(() => {
    const byId = new Map<string, TreeNode>(categories.map((c) => [c.id, { ...c, children: [] }]));
    const roots: TreeNode[] = [];
    for (const node of byId.values()) {
      if (node.parent_id && byId.has(node.parent_id)) byId.get(node.parent_id)!.children.push(node);
      else roots.push(node);
    }
    const sortTree = (nodes: TreeNode[]) => {
      nodes.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
      nodes.forEach((n) => sortTree(n.children));
    };
    sortTree(roots);
    return roots;
  }, [categories]);

  const filtered = React.useMemo(() => {
    if (!query.trim()) return tree;
    const needle = query.trim().toLowerCase();
    const match = (node: TreeNode): TreeNode | null => {
      const kids = node.children.map(match).filter(Boolean) as TreeNode[];
      if (node.name.toLowerCase().includes(needle) || kids.length) return { ...node, children: kids };
      return null;
    };
    return tree.map(match).filter(Boolean) as TreeNode[];
  }, [tree, query]);

  async function handleDelete() {
    if (!deleting) return;
    const result = await deleteCategory(deleting.id);
    if (result.ok) {
      toast.success(result.message ?? 'Category deleted');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  async function move(node: TreeNode, siblings: TreeNode[], direction: -1 | 1) {
    const index = siblings.findIndex((s) => s.id === node.id);
    const target = index + direction;
    if (target < 0 || target >= siblings.length) return;

    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    const result = await reorderCategories(
      reordered.map((c, i) => ({ id: c.id, sort_order: i })),
    );
    if (result.ok) router.refresh();
    else toast.error(result.error);
  }

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function renderNode(node: TreeNode, siblings: TreeNode[], depth = 0) {
    const isOpen = expanded.has(node.id) || Boolean(query.trim());
    const hasChildren = node.children.length > 0;

    return (
      <li key={node.id}>
        <div
          className={cn(
            'group flex items-center gap-2 rounded-lg border bg-card p-3 transition-colors hover:border-primary/25',
            node.status !== 'active' && 'opacity-60',
          )}
          // Smaller indent on phones so a depth-3 row still has room to breathe.
          style={{ marginLeft: `calc(${depth} * var(--cat-indent, 20px))` }}
        >
          <button
            type="button"
            onClick={() => hasChildren && toggle(node.id)}
            className={cn('shrink-0 rounded p-0.5', !hasChildren && 'invisible')}
            aria-expanded={hasChildren ? isOpen : undefined}
            aria-label={isOpen ? 'Collapse' : 'Expand'}
          >
            {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>

          <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary-soft text-primary">
            {node.image_url ? (
              <Image src={node.image_url} alt="" fill sizes="36px" className="object-cover" />
            ) : (
              <CategoryIcon name={node.icon} className="size-4" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-medium">{node.name}</p>
              {node.featured && <Badge variant="accent">Featured</Badge>}
              {node.status !== 'active' && <Badge variant="muted">Hidden</Badge>}
            </div>
            <p className="truncate text-xs text-muted-foreground">
              <span className="font-mono">/{node.slug}</span> · {node.product_count} product
              {node.product_count === 1 ? '' : 's'}
              {hasChildren && ` · ${node.children.length} sub-categories`}
            </p>
          </div>

          <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => move(node, siblings, -1)}
              aria-label="Move up"
              className="opacity-0 group-hover:opacity-100"
            >
              <Icons.ChevronUp className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => move(node, siblings, 1)}
              aria-label="Move down"
              className="opacity-0 group-hover:opacity-100"
            >
              <Icons.ChevronDown className="size-4" />
            </Button>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${node.name}`}>
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setEditing(node)}>
                <Pencil /> Edit
              </DropdownMenuItem>
              {node.depth < 3 && (
                <DropdownMenuItem onSelect={() => setCreating({ parentId: node.id })}>
                  <Plus /> Add sub-category
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link href={`/categories/${node.slug}`} target="_blank">
                  <ExternalLink /> View on site
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={() => setDeleting(node)}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {isOpen && hasChildren && (
          <ul className="mt-2 space-y-2">
            {node.children.map((child) => renderNode(child, node.children, depth + 1))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a category"
            className="h-9 w-56 pl-8"
            aria-label="Search categories"
          />
        </div>
        <Button className="ml-auto" onClick={() => setCreating({ parentId: null })}>
          <Plus className="size-4" /> New category
        </Button>
      </div>

      {/* Indent scales with the viewport rather than being fixed at 20px. */}
      <style>{`@media (max-width: 640px){ [data-category-tree]{ --cat-indent: 10px } }`}</style>

      {filtered.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title={query ? `No category matches “${query}”` : 'No categories yet'}
          description={
            query
              ? 'Try a shorter search term.'
              : 'Categories are how shoppers narrow down the catalogue. Create a few top-level ones first, then nest sub-categories inside them.'
          }
          action={{ label: 'Create the first category', onClick: () => setCreating({ parentId: null }) }}
        />
      ) : (
        <ul data-category-tree className="space-y-2">
          {filtered.map((node) => renderNode(node, filtered))}
        </ul>
      )}

      {creating && (
        <CategoryDialog
          key={`new-${creating.parentId}`}
          parentId={creating.parentId}
          categories={categories}
          open
          onOpenChange={(v) => !v && setCreating(null)}
          onSaved={() => {
            setCreating(null);
            router.refresh();
          }}
        />
      )}

      {editing && (
        <CategoryDialog
          key={editing.id}
          category={editing}
          categories={categories}
          open
          onOpenChange={(v) => !v && setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description={
          deleting && deleting.product_count > 0 ? (
            <>
              <strong>{deleting.product_count} product(s)</strong> use this category. Rather than
              orphaning them, it will be <strong>hidden</strong> instead of deleted — reassign those
              products first if you really want it gone.
            </>
          ) : (
            'This category will be removed. Sub-categories must be moved or deleted first.'
          )
        }
        confirmLabel={deleting && deleting.product_count > 0 ? 'Hide category' : 'Delete category'}
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}

function CategoryDialog({
  category,
  parentId,
  categories,
  open,
  onOpenChange,
  onSaved,
}: {
  category?: Row;
  parentId?: string | null;
  categories: Row[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  const [name, setName] = React.useState(category?.name ?? '');
  const [slug, setSlug] = React.useState(category?.slug ?? '');
  const [slugTouched, setSlugTouched] = React.useState(Boolean(category));
  const [parent, setParent] = React.useState(category?.parent_id ?? parentId ?? '');
  const [icon, setIcon] = React.useState(category?.icon ?? '');
  const [featured, setFeatured] = React.useState(category?.featured ?? false);
  const [active, setActive] = React.useState((category?.status ?? 'active') === 'active');
  const [image, setImage] = React.useState<UploadedImage[]>(
    category?.image_url ? [{ image_url: category.image_url }] : [],
  );

  React.useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  // A category cannot be nested under itself or its own descendants.
  const parentOptions = categories.filter(
    (c) =>
      c.id !== category?.id &&
      c.depth < 3 &&
      !(category && c.path.startsWith(`${category.path}/`)),
  );

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const result = await saveCategory(
      {
        name,
        slug: slug || undefined,
        parent_id: parent || null,
        description: String(formData.get('description') ?? ''),
        image_url: image[0]?.image_url ?? null,
        icon: icon || null,
        sort_order: Number(formData.get('sort_order') ?? 0),
        featured,
        status: active ? 'active' : 'inactive',
      },
      category?.id,
    );

    if (result.ok) {
      toast.success(result.message ?? 'Saved');
      onSaved();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{category ? `Edit ${category.name}` : 'New category'}</DialogTitle>
          <DialogDescription>
            Categories can nest up to four levels deep. Shoppers see the icon or image you pick here
            on the homepage and category pages.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1 scrollbar-thin" noValidate>
          <FormError message={error} />

          {/* Live preview so the choice of icon and name is obvious */}
          <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-4">
            <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-primary">
              {image[0]?.image_url ? (
                <Image src={image[0].image_url} alt="" fill sizes="56px" className="object-cover" />
              ) : (
                <CategoryIcon name={icon || null} className="size-6" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{name || 'Category name'}</p>
              <p className="truncate text-xs text-muted-foreground">
                /categories/{slug || 'slug'}
              </p>
            </div>
            <div className="ml-auto flex gap-1.5">
              {featured && <Badge variant="accent">Featured</Badge>}
              <Badge variant={active ? 'success' : 'muted'}>{active ? 'Visible' : 'Hidden'}</Badge>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="cat-name" label="Name" error={fieldErrors.name} required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
                disabled={pending}
                placeholder="Electronics"
              />
            </FormField>

            <FormField id="cat-slug" label="Web address" error={fieldErrors.slug}>
              <Input
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(slugify(e.target.value));
                }}
                disabled={pending}
                className="font-mono"
              />
            </FormField>
          </div>

          <FormField
            id="cat-description"
            label="Description"
            error={fieldErrors.description}
            hint="Shown on the category page and used for SEO."
          >
            <Textarea
              name="description"
              defaultValue={category?.description ?? ''}
              rows={2}
              maxLength={500}
              disabled={pending}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="cat-parent">Parent category</Label>
              <Select value={parent} onValueChange={setParent} disabled={pending}>
                <SelectTrigger id="cat-parent" className="mt-1.5">
                  <SelectValue placeholder="None — top level" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">None — top level</SelectItem>
                  {parentOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {'— '.repeat(option.depth)}
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.parent_id && (
                <p role="alert" className="mt-1.5 text-xs text-destructive">
                  {fieldErrors.parent_id[0]}
                </p>
              )}
            </div>

            <FormField
              id="cat-sort"
              label="Sort order"
              error={fieldErrors.sort_order}
              hint="Lower numbers appear first."
            >
              <Input
                name="sort_order"
                type="number"
                min={0}
                max={9999}
                defaultValue={category?.sort_order ?? 0}
                className="no-spinner"
                disabled={pending}
              />
            </FormField>
          </div>

          <div>
            <Label>Icon</Label>
            <p className="mb-2 mt-0.5 text-xs text-muted-foreground">
              Used when no image is uploaded.
            </p>
            <div className="grid max-h-40 grid-cols-6 gap-1.5 overflow-y-auto rounded-lg border p-2 scrollbar-thin sm:grid-cols-9">
              <button
                type="button"
                onClick={() => setIcon('')}
                aria-pressed={icon === ''}
                className={cn(
                  'flex aspect-square items-center justify-center rounded-md border text-muted-foreground transition-colors hover:bg-muted',
                  icon === '' && 'border-primary bg-primary-soft text-primary',
                )}
                title="No icon"
              >
                <Icons.Tag className="size-4" />
              </button>
              {ICON_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => setIcon(choice)}
                  aria-pressed={icon === choice}
                  className={cn(
                    'flex aspect-square items-center justify-center rounded-md border transition-colors hover:bg-muted',
                    icon === choice && 'border-primary bg-primary-soft text-primary',
                  )}
                  title={choice}
                >
                  <CategoryIcon name={choice} className="size-4" />
                </button>
              ))}
            </div>
          </div>

          <ImageUploader
            label="Category image (optional)"
            value={image}
            onChange={setImage}
            bucket={BUCKETS.category}
            folder="categories"
            single
            disabled={pending}
            hint="Overrides the icon. Square, up to 2 MB."
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="cat-featured">Feature on homepage</Label>
                <p className="text-xs text-muted-foreground">Top-level categories only.</p>
              </div>
              <Switch id="cat-featured" checked={featured} onCheckedChange={setFeatured} disabled={pending} />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="cat-active" className="flex items-center gap-1.5">
                  {active ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  Visible
                </Label>
                <p className="text-xs text-muted-foreground">Hidden categories are not browsable.</p>
              </div>
              <Switch id="cat-active" checked={active} onCheckedChange={setActive} disabled={pending} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingText="Saving…">
              {category ? 'Save changes' : 'Create category'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
