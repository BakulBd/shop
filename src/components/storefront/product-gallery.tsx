'use client';

import * as React from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';

import { cn } from '@/lib/utils';
import type { ProductImage } from '@/types/database';

export function ProductGallery({
  images,
  productName,
  activeImageUrl,
}: {
  images: ProductImage[];
  productName: string;
  /** Set when a variant with its own photo is selected. */
  activeImageUrl?: string | null;
}) {
  const [index, setIndex] = React.useState(0);

  const gallery = React.useMemo(() => {
    if (!activeImageUrl) return images;
    const existing = images.findIndex((i) => i.image_url === activeImageUrl);
    if (existing !== -1) return images;
    return [
      { id: 'variant', image_url: activeImageUrl, alt_text: productName } as ProductImage,
      ...images,
    ];
  }, [images, activeImageUrl, productName]);

  React.useEffect(() => {
    if (!activeImageUrl) return;
    const found = gallery.findIndex((i) => i.image_url === activeImageUrl);
    if (found !== -1) setIndex(found);
  }, [activeImageUrl, gallery]);

  if (!gallery.length) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-xl border bg-muted">
        <ImageOff className="size-10 text-muted-foreground/40" aria-hidden="true" />
        <span className="sr-only">No image available</span>
      </div>
    );
  }

  const current = gallery[Math.min(index, gallery.length - 1)];
  const step = (delta: number) =>
    setIndex((i) => (i + delta + gallery.length) % gallery.length);

  return (
    <div className="space-y-3">
      <div className="group relative aspect-square overflow-hidden rounded-xl border bg-muted">
        <Image
          key={current.id}
          src={current.image_url}
          alt={current.alt_text ?? productName}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 45vw"
          className="object-cover animate-fade-in"
        />

        {gallery.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-background/85 p-2 shadow-sm backdrop-blur transition-opacity hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100"
              aria-label="Previous image"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-background/85 p-2 shadow-sm backdrop-blur transition-opacity hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100"
              aria-label="Next image"
            >
              <ChevronRight className="size-4" />
            </button>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-background/85 px-2.5 py-1 text-xs font-medium backdrop-blur">
              {index + 1} / {gallery.length}
            </div>
          </>
        )}
      </div>

      {gallery.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label="Product images">
          {gallery.map((image, i) => (
            <li key={image.id}>
              <button
                type="button"
                role="tab"
                aria-selected={i === index}
                onClick={() => setIndex(i)}
                className={cn(
                  'relative size-16 shrink-0 overflow-hidden rounded-lg border-2 transition-colors sm:size-20',
                  i === index ? 'border-primary' : 'border-transparent hover:border-border',
                )}
              >
                <Image
                  src={image.image_url}
                  alt=""
                  fill
                  sizes="80px"
                  className="object-cover"
                />
                <span className="sr-only">View image {i + 1}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
