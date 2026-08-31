import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Package, Store } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Rating } from '@/components/ui/rating';
import type { Shop } from '@/types/database';

export function ShopCard({ shop, className }: { shop: Shop; className?: string }) {
  return (
    <Link
      href={`/shops/${shop.slug}`}
      className={cn(
        'group flex flex-col overflow-hidden rounded-xl border bg-card transition-all',
        'hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md',
        className,
      )}
    >
      <div className="relative h-24 overflow-hidden bg-gradient-to-br from-primary/12 via-muted to-accent/10">
        {shop.banner_url && (
          <Image
            src={shop.banner_url}
            alt=""
            fill
            sizes="(max-width: 768px) 100vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 pt-0">
        <div className="-mt-7 mb-3 flex size-14 items-center justify-center overflow-hidden rounded-xl border-4 border-card bg-muted">
          {shop.logo_url ? (
            <Image src={shop.logo_url} alt="" width={56} height={56} className="size-full object-cover" />
          ) : (
            <Store className="size-5 text-muted-foreground" aria-hidden="true" />
          )}
        </div>

        <h3 className="truncate font-display font-semibold group-hover:text-primary">{shop.name}</h3>
        {shop.description && (
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{shop.description}</p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Package className="size-3.5" />
            {shop.product_count} product{shop.product_count === 1 ? '' : 's'}
          </span>
          {shop.city && (
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5" />
              {shop.city}
            </span>
          )}
        </div>

        <div className="mt-2">
          <Rating value={shop.rating_average} count={shop.rating_count} />
        </div>
      </div>
    </Link>
  );
}
