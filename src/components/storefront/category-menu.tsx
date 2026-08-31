'use client';

import Link from 'next/link';
import { ChevronDown, LayoutGrid } from 'lucide-react';

import {
  DropdownMenu, DropdownMenuContent, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CategoryNode } from '@/lib/queries/catalog';

export function CategoryMenu({ categories }: { categories: CategoryNode[] }) {
  if (!categories.length) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-1.5 rounded-md bg-muted px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <LayoutGrid className="size-4" />
        Categories
        <ChevronDown className="size-3.5 opacity-60" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        className="w-[min(52rem,calc(100vw-2rem))] p-4"
        sideOffset={8}
      >
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          {categories.slice(0, 8).map((parent) => (
            <div key={parent.id} className="min-w-0">
              <Link
                href={`/categories/${parent.slug}`}
                className="block truncate text-sm font-semibold hover:text-primary"
              >
                {parent.name}
              </Link>
              <ul className="mt-2 space-y-1.5">
                {parent.children.slice(0, 5).map((child) => (
                  <li key={child.id}>
                    <Link
                      href={`/categories/${child.slug}`}
                      className="block truncate text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {child.name}
                    </Link>
                  </li>
                ))}
                {parent.children.length > 5 && (
                  <li>
                    <Link
                      href={`/categories/${parent.slug}`}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      +{parent.children.length - 5} more
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-4 border-t pt-3">
          <Link href="/categories" className="text-sm font-medium text-primary hover:underline">
            Browse every category →
          </Link>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
