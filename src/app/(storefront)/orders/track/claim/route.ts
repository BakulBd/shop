import { NextResponse, type NextRequest } from 'next/server';

import { rememberGuestToken } from '@/lib/orders/guest-session';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Takes the token out of the URL.
 *
 * A page cannot set a cookie — Next allows that only in a Server Action or a
 * Route Handler — so the handoff lives here. The emailed link lands on
 * `/orders/track?token=…`, that page bounces here, this stores the token in an
 * httpOnly cookie and redirects to a clean `/orders/track`.
 *
 * The extra hop happens once, and it is what keeps the only credential for a
 * guest order out of the page HTML, the browser history and the `Referer`
 * header of every link on the page.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');
  const destination = new URL('/orders/track', request.nextUrl.origin);

  if (!token || !UUID.test(token)) {
    // A malformed token is not worth a distinct error: the tracking page
    // already explains that the link is the only way in.
    return NextResponse.redirect(destination, { status: 307 });
  }

  await rememberGuestToken(token);
  return NextResponse.redirect(destination, { status: 307 });
}
