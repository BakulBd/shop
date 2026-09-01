import Image from 'next/image';
import Link from 'next/link';
import * as Icons from 'lucide-react';

import { cn } from '@/lib/utils';
import type { Category } from '@/types/database';
import { GeneratedArt } from '@/components/graphics/placeholder';

/** Categories are stored with a Lucide icon name; fall back to a neutral tag. */
function CategoryIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon =
    (name && (Icons as unknown as Record<string, Icons.LucideIcon>)[name]) || Icons.Tag;
  return <Icon className={className} aria-hidden="true" />;
}

export function CategoryCard({ category, className }: { category: Category; className?: string }) {
  return (
    <Link
      href={`/categories/${category.slug}`}
      className={cn(
        'group relative flex flex-col items-center gap-3 overflow-hidden rounded-xl border bg-card p-4 text-center',
        'transition-[transform,box-shadow,border-color] duration-200 ease-out',
        'hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg',
        className,
      )}
    >
      {/* Generated from the name, so each category tile is distinct without
          anyone having to upload artwork for it. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.55] transition-opacity duration-300 group-hover:opacity-90"
      >
        <GeneratedArt seed={category.slug} className="bg-transparent" />
      </span>
      <span className="relative flex size-14 items-center justify-center overflow-hidden rounded-full bg-card text-primary shadow-sm ring-1 ring-border transition-transform duration-200 group-hover:scale-110">
        {category.image_url ? (
          <Image src={category.image_url} alt="" fill sizes="56px" className="object-cover" />
        ) : (
          <CategoryIcon name={category.icon} className="size-6" />
        )}
      </span>
      <span className="relative text-sm font-medium leading-tight">{category.name}</span>
    </Link>
  );
}
