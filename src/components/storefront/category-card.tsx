import Image from 'next/image';
import Link from 'next/link';
import * as Icons from 'lucide-react';

import { cn } from '@/lib/utils';
import type { Category } from '@/types/database';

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
        'group relative flex flex-col items-center gap-3 overflow-hidden rounded-xl border bg-card p-4 text-center transition-all',
        'hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md',
        className,
      )}
    >
      <span className="relative flex size-14 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-primary transition-transform group-hover:scale-105">
        {category.image_url ? (
          <Image src={category.image_url} alt="" fill sizes="56px" className="object-cover" />
        ) : (
          <CategoryIcon name={category.icon} className="size-6" />
        )}
      </span>
      <span className="text-sm font-medium leading-tight">{category.name}</span>
    </Link>
  );
}
