import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';

import { getCategoryBySlug } from '@/lib/queries/catalog';
import { siteConfig } from '@/lib/config/site';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) return { title: 'Category not found', robots: { index: false, follow: false } };

  return {
    title: category.name,
    description:
      category.description ?? `Shop ${category.name} from independent vendors on ${siteConfig.name}.`,
    alternates: { canonical: `/categories/${category.slug}` },
  };
}

/**
 * Category pages are the products page pre-filtered, so there is exactly one
 * listing implementation (and one place where filters and pagination live).
 */
export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();

  const rest = await searchParams;
  const query = new URLSearchParams();
  query.set('category', category.slug);
  for (const [key, value] of Object.entries(rest)) {
    if (key === 'category') continue;
    if (typeof value === 'string') query.set(key, value);
  }

  redirect(`/products?${query.toString()}`);
}
