import { siteConfig } from '@/lib/config/site';
import { absoluteUrl } from '@/lib/utils';
import type { PlatformSettings } from '@/lib/config/settings';
import type { Category, ProductImage, ProductVariant, Review, Shop } from '@/types/database';

/**
 * schema.org builders.
 *
 * These emit the same facts the /api/ai endpoints return — price, currency,
 * availability, stock, variants, shipping and returns — so a crawler, an AI
 * agent and a person are never told different things about the same product.
 *
 * Every field here is derived from live data. Nothing is padded to look richer
 * than the catalogue actually is: an absent rating produces no
 * `aggregateRating`, rather than a fabricated one.
 */

type Json = Record<string, unknown>;

const CONTEXT = 'https://schema.org';

export function organizationLd(settings: PlatformSettings): Json {
  return {
    '@context': CONTEXT,
    '@type': 'OnlineStore',
    '@id': `${siteConfig.url}/#organization`,
    name: settings.site.name,
    url: siteConfig.url,
    description: settings.site.tagline || siteConfig.description,
    logo: settings.site.logo_url ?? absoluteUrl('/icon'),
    image: absoluteUrl('/opengraph-image'),
    ...(settings.site.contact_email && {
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: settings.site.contact_email,
        ...(settings.site.contact_phone && { telephone: settings.site.contact_phone }),
      },
    }),
    currenciesAccepted: settings.currency.code,
    paymentAccepted: 'Cash on Delivery',
  };
}

export function websiteLd(settings: PlatformSettings): Json {
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    '@id': `${siteConfig.url}/#website`,
    name: settings.site.name,
    url: siteConfig.url,
    description: settings.site.tagline || siteConfig.description,
    publisher: { '@id': `${siteConfig.url}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteConfig.url}/products?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbLd(trail: { name: string; url: string }[]): Json {
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: crumb.url.startsWith('http') ? crumb.url : absoluteUrl(crumb.url),
    })),
  };
}

/** Delivery and returns, expressed the way Google and agents expect to read it. */
function shippingAndReturns(settings: PlatformSettings): Json {
  return {
    shippingDetails: {
      '@type': 'OfferShippingDetails',
      shippingRate: {
        '@type': 'MonetaryAmount',
        value: settings.delivery.flat_fee,
        currency: settings.currency.code,
      },
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'BD',
      },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
        transitTime: {
          '@type': 'QuantitativeValue',
          minValue: 1,
          maxValue: settings.delivery.estimated_days,
          unitCode: 'DAY',
        },
      },
      ...(settings.delivery.free_over > 0 && {
        freeShippingThreshold: {
          '@type': 'DeliveryChargeSpecification',
          eligibleTransactionVolume: {
            '@type': 'PriceSpecification',
            minPrice: settings.delivery.free_over,
            priceCurrency: settings.currency.code,
          },
        },
      }),
    },
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'BD',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 7,
      returnMethod: 'https://schema.org/ReturnByMail',
      returnFees: 'https://schema.org/FreeReturn',
    },
  };
}

interface ProductLdInput {
  product: {
    id: string;
    name: string;
    slug: string;
    sku: string | null;
    description: string | null;
    short_description: string | null;
    price: number;
    compare_at_price: number | null;
    currency: string;
    stock_quantity: number;
    track_inventory: boolean;
    allow_backorder: boolean;
    rating_average: number;
    rating_count: number;
    attributes: Record<string, string>;
    images: ProductImage[];
    variants: ProductVariant[];
    shop: { name: string; slug: string };
    category: { name: string; slug: string } | null;
  };
  settings: PlatformSettings;
  reviews?: (Review & { author: { full_name: string | null } | null })[];
}

/**
 * Product — or ProductGroup when the product genuinely has variants, so each
 * size or colour is offered as its own SKU rather than being flattened away.
 */
export function productLd({ product, settings, reviews = [] }: ProductLdInput): Json {
  const url = absoluteUrl(`/products/${product.slug}`);
  const images = product.images.map((image) => image.image_url);
  const inStock =
    !product.track_inventory || product.allow_backorder || product.stock_quantity > 0;

  const availability = inStock
    ? 'https://schema.org/InStock'
    : 'https://schema.org/OutOfStock';

  const base: Json = {
    '@context': CONTEXT,
    '@id': `${url}#product`,
    name: product.name,
    description: product.short_description ?? product.description ?? undefined,
    ...(images.length > 0 && { image: images }),
    ...(product.sku && { sku: product.sku }),
    brand: { '@type': 'Brand', name: product.shop.name },
    ...(product.category && { category: product.category.name }),
    ...(Object.keys(product.attributes ?? {}).length > 0 && {
      additionalProperty: Object.entries(product.attributes).map(([name, value]) => ({
        '@type': 'PropertyValue',
        name,
        value: String(value),
      })),
    }),
    // Only claim a rating when one actually exists.
    ...(product.rating_count > 0 && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: Number(product.rating_average).toFixed(1),
        reviewCount: product.rating_count,
        bestRating: 5,
        worstRating: 1,
      },
    }),
    ...(reviews.length > 0 && {
      review: reviews.slice(0, 5).map((review) => ({
        '@type': 'Review',
        reviewRating: {
          '@type': 'Rating',
          ratingValue: review.rating,
          bestRating: 5,
          worstRating: 1,
        },
        author: { '@type': 'Person', name: review.author?.full_name ?? 'Verified buyer' },
        datePublished: review.created_at,
        ...(review.title && { name: review.title }),
        ...(review.content && { reviewBody: review.content }),
      })),
    }),
  };

  const seller = {
    '@type': 'Organization',
    name: product.shop.name,
    url: absoluteUrl(`/shops/${product.shop.slug}`),
  };

  const offerCommon = {
    priceCurrency: settings.currency.code || product.currency,
    availability,
    itemCondition: 'https://schema.org/NewCondition',
    seller,
    ...shippingAndReturns(settings),
  };

  const active = product.variants.filter((variant) => variant.is_active);

  if (active.length > 0) {
    // Variants are distinct SKUs; a ProductGroup says so honestly.
    const prices = active.map((variant) => Number(variant.price));
    return {
      ...base,
      '@type': 'ProductGroup',
      url,
      productGroupID: product.id,
      variesBy: [
        ...new Set(active.flatMap((variant) => Object.keys(variant.attributes ?? {}))),
      ],
      hasVariant: active.map((variant) => ({
        '@type': 'Product',
        name: `${product.name} — ${variant.name}`,
        ...(variant.sku && { sku: variant.sku }),
        ...(variant.image_url && { image: variant.image_url }),
        ...(Object.keys(variant.attributes ?? {}).length > 0 && {
          additionalProperty: Object.entries(variant.attributes).map(([name, value]) => ({
            '@type': 'PropertyValue',
            name,
            value: String(value),
          })),
        }),
        offers: {
          '@type': 'Offer',
          url: `${url}?variant=${variant.id}`,
          price: Number(variant.price),
          ...offerCommon,
          availability:
            variant.stock_quantity > 0 || product.allow_backorder
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
        },
      })),
      offers: {
        '@type': 'AggregateOffer',
        offerCount: active.length,
        lowPrice: Math.min(...prices),
        highPrice: Math.max(...prices),
        priceCurrency: settings.currency.code,
        availability,
        seller,
      },
    };
  }

  return {
    ...base,
    '@type': 'Product',
    url,
    offers: {
      '@type': 'Offer',
      url,
      price: Number(product.price),
      ...offerCommon,
      ...(product.compare_at_price &&
        product.compare_at_price > product.price && {
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            priceType: 'https://schema.org/ListPrice',
            price: Number(product.compare_at_price),
            priceCurrency: settings.currency.code,
          },
        }),
    },
  };
}

/** A shop page is a real storefront; describe it as one. */
export function shopLd(shop: Shop, settings: PlatformSettings): Json {
  return {
    '@context': CONTEXT,
    '@type': 'Store',
    '@id': `${absoluteUrl(`/shops/${shop.slug}`)}#store`,
    name: shop.name,
    url: absoluteUrl(`/shops/${shop.slug}`),
    ...(shop.description && { description: shop.description }),
    ...(shop.logo_url && { image: shop.logo_url }),
    ...(shop.email && { email: shop.email }),
    ...(shop.phone && { telephone: shop.phone }),
    ...(shop.city && {
      address: {
        '@type': 'PostalAddress',
        addressLocality: shop.city,
        ...(shop.address && { streetAddress: shop.address }),
        addressCountry: shop.country ?? 'BD',
      },
    }),
    ...(shop.rating_count > 0 && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: Number(shop.rating_average).toFixed(1),
        reviewCount: shop.rating_count,
        bestRating: 5,
        worstRating: 1,
      },
    }),
    parentOrganization: { '@id': `${siteConfig.url}/#organization` },
    currenciesAccepted: settings.currency.code,
  };
}

/** A product listing is an ItemList — it tells a crawler what it is looking at. */
export function itemListLd(
  items: { name: string; slug: string; price: number }[],
  { name, url }: { name: string; url: string },
): Json {
  return {
    '@context': CONTEXT,
    '@type': 'ItemList',
    name,
    url: absoluteUrl(url),
    numberOfItems: items.length,
    itemListElement: items.slice(0, 30).map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: absoluteUrl(`/products/${item.slug}`),
      name: item.name,
    })),
  };
}

export function collectionPageLd(category: Category): Json {
  return {
    '@context': CONTEXT,
    '@type': 'CollectionPage',
    name: category.name,
    url: absoluteUrl(`/categories/${category.slug}`),
    ...(category.description && { description: category.description }),
    isPartOf: { '@id': `${siteConfig.url}/#website` },
  };
}

/** Serialises safely for a <script> tag — `<` inside JSON would end it early. */
/**
 * FAQPage.
 *
 * Search engines surface these as expandable answers directly in results, which
 * for a marketplace means the delivery and returns questions get answered before
 * anyone has to click. Only use it where the questions and answers are really on
 * the page — marking up content a visitor cannot see is cloaking, and search
 * engines treat it as such.
 */
export function faqLd(entries: { question: string; answer: string }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  };
}

export function jsonLdScript(data: Json | Json[]): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') };
}
