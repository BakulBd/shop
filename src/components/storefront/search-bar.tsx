'use client';

import * as React from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Clock, Loader2, Search, Store, Tag, TrendingUp, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { clearRecentSearches, readRecentSearches, recordSearch } from '@/lib/guest-cart';
import { Input } from '@/components/ui/input';
import type { SearchSuggestion } from '@/types/database';

const ICONS = { product: Search, category: Tag, shop: Store } as const;

/**
 * Search with debounced type-ahead.
 *
 * Suggestions come from a single indexed RPC, so typing does not fan out into
 * one query per keystroke against the products table.
 */
export function SearchBar({
  className,
  autoFocus,
  onNavigate,
  placeholder = 'Search products, shops and categories',
}: {
  className?: string;
  autoFocus?: boolean;
  onNavigate?: () => void;
  placeholder?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [suggestions, setSuggestions] = React.useState<SearchSuggestion[]>([]);
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [highlight, setHighlight] = React.useState(-1);
  const [recent, setRecent] = React.useState<string[]>([]);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  // Recent searches live in this browser only — never sent anywhere.
  React.useEffect(() => setRecent(readRecentSearches()), []);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('suggest failed');
        const data = (await res.json()) as { suggestions: SearchSuggestion[] };
        setSuggestions(data.suggestions ?? []);
        setOpen(true);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  React.useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  function go(href: string, term?: string) {
    if (term) {
      recordSearch(term);
      setRecent(readRecentSearches());
    }
    setOpen(false);
    setQuery('');
    onNavigate?.();
    router.push(href);
  }

  function hrefFor(s: SearchSuggestion) {
    return s.kind === 'product'
      ? `/products/${s.slug}`
      : s.kind === 'shop'
        ? `/shops/${s.slug}`
        : `/categories/${s.slug}`;
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const chosen = highlight >= 0 ? suggestions[highlight] : undefined;
    if (chosen) return go(hrefFor(chosen), chosen.label);
    if (query.trim()) go(`/products?q=${encodeURIComponent(query.trim())}`, query.trim());
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open || !suggestions.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((h) => (h + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((h) => (h <= 0 ? suggestions.length - 1 : h - 1));
    } else if (event.key === 'Escape') {
      setOpen(false);
      setHighlight(-1);
    }
  }

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <form onSubmit={onSubmit} role="search">
        <label htmlFor="site-search" className="sr-only">
          Search
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="site-search"
            type="search"
            value={query}
            autoFocus={autoFocus}
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-controls="search-suggestions"
            aria-autocomplete="list"
            placeholder={placeholder}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlight(-1);
            }}
            onFocus={() => setOpen(suggestions.length > 0 || recent.length > 0)}
            onKeyDown={onKeyDown}
            className="h-11 rounded-full pl-9 pr-20 no-spinner"
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            {query && !loading && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSuggestions([]);
                }}
                className="rounded-full p-1 text-muted-foreground hover:bg-muted"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </form>

      {open && suggestions.length === 0 && query.trim().length < 2 && recent.length > 0 && (
        <div className="absolute z-50 mt-2 w-full overflow-hidden rounded-xl border bg-popover p-1 shadow-pop">
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Recent searches
            </span>
            <button
              type="button"
              onClick={() => {
                clearRecentSearches();
                setRecent([]);
              }}
              className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
          </div>
          <ul>
            {recent.map((term) => (
              <li key={term}>
                <button
                  type="button"
                  onClick={() => go(`/products?q=${encodeURIComponent(term)}`, term)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-muted"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                    <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{term}</span>
                  <TrendingUp className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {open && suggestions.length > 0 && (
        <ul
          id="search-suggestions"
          role="listbox"
          className="absolute z-50 mt-2 w-full overflow-hidden rounded-xl border bg-popover p-1 shadow-pop"
        >
          {suggestions.map((s, i) => {
            const Icon = ICONS[s.kind];
            return (
              <li key={`${s.kind}-${s.slug}`} role="option" aria-selected={i === highlight}>
                <button
                  type="button"
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => go(hrefFor(s), s.label)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors',
                    i === highlight ? 'bg-muted' : 'hover:bg-muted',
                  )}
                >
                  {s.image_url ? (
                    <Image
                      src={s.image_url}
                      alt=""
                      width={32}
                      height={32}
                      className="size-8 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Icon className="size-4 text-muted-foreground" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  <span className="shrink-0 text-[11px] uppercase tracking-wide text-muted-foreground">
                    {s.kind}
                  </span>
                </button>
              </li>
            );
          })}
          <li className="border-t pt-1">
            <button
              type="button"
              onClick={() =>
                query.trim() && go(`/products?q=${encodeURIComponent(query.trim())}`, query.trim())
              }
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium text-primary hover:bg-muted"
            >
              <Search className="size-4" />
              See all results for “{query.trim()}”
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
