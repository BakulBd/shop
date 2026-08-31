'use client';

import * as React from 'react';

import { ProductGallery } from '@/components/storefront/product-gallery';
import { ProductPurchase } from '@/components/storefront/product-purchase';
import type { CurrencyConfig } from '@/lib/config/currency';
import type { ProductImage, ProductVariant } from '@/types/database';

/**
 * Bridges the gallery and the variant picker: choosing a variant that has its
 * own photo swaps the main image.
 */
export function ProductDetailClient({
  productId,
  productName,
  images,
  variants,
  basePrice,
  baseCompareAt,
  baseStock,
  trackInventory,
  allowBackorder,
  lowStockThreshold,
  currency,
  wishlisted,
}: {
  productId: string;
  productName: string;
  images: ProductImage[];
  variants: ProductVariant[];
  basePrice: number;
  baseCompareAt: number | null;
  baseStock: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  lowStockThreshold: number;
  currency: CurrencyConfig;
  wishlisted: boolean;
}) {
  const [variantImage, setVariantImage] = React.useState<string | null>(null);

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <ProductGallery images={images} productName={productName} activeImageUrl={variantImage} />
      <div>
        <ProductPurchase
          productId={productId}
          productName={productName}
          basePrice={basePrice}
          baseCompareAt={baseCompareAt}
          baseStock={baseStock}
          trackInventory={trackInventory}
          allowBackorder={allowBackorder}
          lowStockThreshold={lowStockThreshold}
          variants={variants}
          currency={currency}
          wishlisted={wishlisted}
          onVariantImageChange={setVariantImage}
        />
      </div>
    </div>
  );
}
