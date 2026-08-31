import Link from 'next/link';
import type { Metadata } from 'next';
import { LayoutGrid } from 'lucide-react';

import { getCategoryTree } from '@/lib/queries/catalog';
import { siteConfig } from '@/lib/config/site';
import { CategoryCard } from '@/components/storefront/category-card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = {
  title: 'All categories',
  description: `Browse every category on ${siteConfig.name} — from electronics to home, fashion and groceries.`,
  alternates: { canonical: '/categories' },
};

export const revalidate = 600;

export default async function CategoriesPage() {
  const categories = await getCategoryTree();

  return (
    <div className="container py-8">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Browse by category</h1>
        <p className="mt-1 text-muted-foreground">
          {categories.length} top-level {categories.length === 1 ? 'category' : 'categories'}, each
          with its own filters.
        </p>
      </header>

      {categories.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title="No categories yet"
          description="An administrator can create the first category from the admin dashboard, and it will appear here immediately."
          action={{ label: 'Open admin → categories', href: '/admin/categories' }}
        />
      ) : (
        <div className="space-y-10">
          {categories.map((parent) => (
            <section key={parent.id} aria-labelledby={`cat-${parent.id}`}>
              <div className="flex items-end justify-between gap-4">
                <h2 id={`cat-${parent.id}`} className="font-display text-lg font-bold">
                  <Link href={`/categories/${parent.slug}`} className="hover:text-primary">
                    {parent.name}
                  </Link>
                </h2>
                <Link
                  href={`/categories/${parent.slug}`}
                  className="shrink-0 text-sm font-medium text-primary hover:underline"
                >
                  Shop all
                </Link>
              </div>
              {parent.description && (
                <p className="mt-1 text-sm text-muted-foreground">{parent.description}</p>
              )}

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {parent.children.length > 0 ? (
                  parent.children.map((child) => <CategoryCard key={child.id} category={child} />)
                ) : (
                  <CategoryCard category={parent} />
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
