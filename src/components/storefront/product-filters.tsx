'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Filter, RotateCcw, SlidersHorizontal, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Rating } from '@/components/ui/rating';
import { Separator } from '@/components/ui/separator';
import {
  Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger,
} from '@/components/ui/sheet';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';

export interface FilterOption {
  id: string;
  slug: string;
  name: string;
  count?: number;
}

interface ProductFiltersProps {
  categories: FilterOption[];
  shops: FilterOption[];
  currency: CurrencyConfig;
  priceBounds: { min: number; max: number };
  totalResults: number;
}

/**
 * Filters live entirely in the URL.
 *
 * That makes every filtered view shareable, bookmarkable and cacheable, and
 * means the server can do the filtering in SQL rather than shipping the whole
 * catalogue to the browser.
 */
export function ProductFilters(props: ProductFiltersProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden w-64 shrink-0 lg:block" aria-label="Filters">
        <div className="sticky top-32 max-h-[calc(100dvh-9rem)] overflow-y-auto pr-2 scrollbar-thin">
          <FilterControls {...props} />
        </div>
      </aside>

      {/* Mobile drawer */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="outline" size="sm" className="lg:hidden">
            <SlidersHorizontal className="size-4" />
            Filters
            <ActiveCount />
          </Button>
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-[88dvh] p-0">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Filter className="size-4" /> Filter products
            </SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-5 py-4 scrollbar-thin">
            <FilterControls {...props} />
          </div>
          <SheetFooter>
            <Button className="w-full" onClick={() => setOpen(false)}>
              Show {props.totalResults} result{props.totalResults === 1 ? '' : 's'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}

function ActiveCount() {
  const searchParams = useSearchParams();
  const keys = ['category', 'shop', 'min_price', 'max_price', 'rating', 'in_stock', 'on_sale', 'featured'];
  const count = keys.filter((k) => searchParams.get(k)).length;
  if (!count) return null;
  return (
    <Badge variant="default" className="ml-1 size-5 justify-center p-0 text-[10px]">
      {count}
    </Badge>
  );
}

function FilterControls({ categories, shops, currency, priceBounds, totalResults }: ProductFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [minPrice, setMinPrice] = React.useState(searchParams.get('min_price') ?? '');
  const [maxPrice, setMaxPrice] = React.useState(searchParams.get('max_price') ?? '');

  React.useEffect(() => {
    setMinPrice(searchParams.get('min_price') ?? '');
    setMaxPrice(searchParams.get('max_price') ?? '');
  }, [searchParams]);

  const setParam = React.useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value === null || value === '') params.delete(key);
      else params.set(key, value);
      params.delete('page'); // any filter change resets pagination
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const activeCategory = searchParams.get('category');
  const activeShop = searchParams.get('shop');
  const activeRating = searchParams.get('rating');
  const hasFilters = [
    'category', 'shop', 'min_price', 'max_price', 'rating', 'in_stock', 'on_sale', 'featured',
  ].some((k) => searchParams.get(k));

  function applyPrice(event: React.FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    if (minPrice) params.set('min_price', minPrice);
    else params.delete('min_price');
    if (maxPrice) params.set('max_price', maxPrice);
    else params.delete('max_price');
    params.delete('page');
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function clearAll() {
    const params = new URLSearchParams();
    const q = searchParams.get('q');
    if (q) params.set('q', q);
    router.push(params.toString() ? `${pathname}?${params.toString()}` : pathname, { scroll: false });
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between pb-2">
        <p className="text-sm font-semibold">
          {totalResults} result{totalResults === 1 ? '' : 's'}
        </p>
        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" /> Clear all
          </button>
        )}
      </div>

      {hasFilters && (
        <div className="flex flex-wrap gap-1.5 pb-3">
          {[
            activeCategory && { key: 'category', label: categories.find((c) => c.slug === activeCategory)?.name ?? activeCategory },
            activeShop && { key: 'shop', label: shops.find((s) => s.slug === activeShop)?.name ?? activeShop },
            searchParams.get('min_price') && { key: 'min_price', label: `From ${formatMoney(Number(searchParams.get('min_price')), currency)}` },
            searchParams.get('max_price') && { key: 'max_price', label: `Up to ${formatMoney(Number(searchParams.get('max_price')), currency)}` },
            activeRating && { key: 'rating', label: `${activeRating}★ & up` },
            searchParams.get('in_stock') && { key: 'in_stock', label: 'In stock' },
            searchParams.get('on_sale') && { key: 'on_sale', label: 'On sale' },
            searchParams.get('featured') && { key: 'featured', label: 'Featured' },
          ]
            .filter(Boolean)
            .map((chip) => {
              const c = chip as { key: string; label: string };
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setParam(c.key, null)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium hover:bg-muted/70"
                >
                  {c.label}
                  <X className="size-3" aria-hidden="true" />
                  <span className="sr-only">Remove filter</span>
                </button>
              );
            })}
        </div>
      )}

      <Separator />

      <Accordion type="multiple" defaultValue={['availability', 'price', 'category', 'rating']}>
        <AccordionItem value="availability">
          <AccordionTrigger>Availability &amp; offers</AccordionTrigger>
          <AccordionContent className="space-y-3">
            {[
              { key: 'in_stock', label: 'In stock only' },
              { key: 'on_sale', label: 'On sale' },
              { key: 'featured', label: 'Featured' },
            ].map((option) => (
              <div key={option.key} className="flex items-center gap-2.5">
                <Checkbox
                  id={`filter-${option.key}`}
                  checked={searchParams.get(option.key) === '1'}
                  onCheckedChange={(checked) => setParam(option.key, checked ? '1' : null)}
                />
                <Label htmlFor={`filter-${option.key}`} className="font-normal">
                  {option.label}
                </Label>
              </div>
            ))}
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="price">
          <AccordionTrigger>Price</AccordionTrigger>
          <AccordionContent>
            <form onSubmit={applyPrice} className="space-y-3">
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder={String(priceBounds.min)}
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  className="no-spinner h-9"
                  aria-label="Minimum price"
                />
                <span className="text-muted-foreground" aria-hidden="true">
                  –
                </span>
                <Input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder={String(priceBounds.max)}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="no-spinner h-9"
                  aria-label="Maximum price"
                />
              </div>
              <Button type="submit" size="sm" variant="outline" className="w-full">
                Apply price
              </Button>
            </form>
          </AccordionContent>
        </AccordionItem>

        {categories.length > 0 && (
          <AccordionItem value="category">
            <AccordionTrigger>Category</AccordionTrigger>
            <AccordionContent>
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scrollbar-thin">
                {categories.map((category) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => setParam('category', activeCategory === category.slug ? null : category.slug)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted',
                        activeCategory === category.slug && 'bg-primary-soft font-medium text-primary',
                      )}
                    >
                      <span className="truncate">{category.name}</span>
                      {category.count !== undefined && (
                        <span className="ml-2 shrink-0 text-xs text-muted-foreground tabular-nums">
                          {category.count}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        )}

        {shops.length > 0 && (
          <AccordionItem value="shop">
            <AccordionTrigger>Shop</AccordionTrigger>
            <AccordionContent>
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scrollbar-thin">
                {shops.map((shop) => (
                  <li key={shop.id}>
                    <button
                      type="button"
                      onClick={() => setParam('shop', activeShop === shop.slug ? null : shop.slug)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted',
                        activeShop === shop.slug && 'bg-primary-soft font-medium text-primary',
                      )}
                    >
                      <span className="truncate">{shop.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        )}

        <AccordionItem value="rating">
          <AccordionTrigger>Customer rating</AccordionTrigger>
          <AccordionContent>
            <ul className="space-y-1.5">
              {[4, 3, 2].map((stars) => (
                <li key={stars}>
                  <button
                    type="button"
                    onClick={() => setParam('rating', activeRating === String(stars) ? null : String(stars))}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted',
                      activeRating === String(stars) && 'bg-primary-soft font-medium text-primary',
                    )}
                  >
                    <Rating value={stars} />
                    <span>&amp; up</span>
                  </button>
                </li>
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

export function SortSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const value = searchParams.get('sort') ?? 'relevance';

  const options = [
    { value: 'relevance', label: 'Most relevant' },
    { value: 'popular', label: 'Best selling' },
    { value: 'newest', label: 'Newest first' },
    { value: 'price_asc', label: 'Price: low to high' },
    { value: 'price_desc', label: 'Price: high to low' },
    { value: 'rating', label: 'Highest rated' },
    { value: 'discount', label: 'Biggest discount' },
  ];

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="sort" className="hidden text-sm text-muted-foreground sm:inline">
        Sort
      </label>
      <select
        id="sort"
        value={value}
        onChange={(e) => {
          const params = new URLSearchParams(searchParams.toString());
          if (e.target.value === 'relevance') params.delete('sort');
          else params.set('sort', e.target.value);
          params.delete('page');
          router.push(`${pathname}?${params.toString()}`, { scroll: false });
        }}
        className="h-9 rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
