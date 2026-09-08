import { NextResponse, type NextRequest } from 'next/server';

import { getReviewPage, type ReviewSort } from '@/lib/queries/engagement';

export const dynamic = 'force-dynamic';

/**
 * Re-reads the review list when a filter or sort changes.
 *
 * A route handler rather than a server action because this is a read: it needs
 * no CSRF ceremony, and the response carries the reader's own `my_vote` flag,
 * which is why it runs under their session rather than being cached publicly.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const product = params.get('product');
  if (!product) {
    return NextResponse.json({ error: 'Missing product.' }, { status: 400 });
  }

  const sort = params.get('sort');
  const rating = Number(params.get('rating'));

  const page = await getReviewPage(product, {
    sort: (['helpful', 'recent', 'rating_high', 'rating_low'] as const).includes(sort as ReviewSort)
      ? (sort as ReviewSort)
      : 'helpful',
    rating: rating >= 1 && rating <= 5 ? rating : null,
    withPhotos: params.get('photos') === 'true',
  });

  return NextResponse.json(page, {
    headers: { 'cache-control': 'private, no-store' },
  });
}
