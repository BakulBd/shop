import 'server-only';

import { cookies } from 'next/headers';

/**
 * Holding a guest's tracking token.
 *
 * The token arrives once, in the emailed link, as `?token=…`. Leaving it there
 * is the obvious thing and the wrong one: Next.js serialises `searchParams`
 * into the RSC payload, so the token ends up in the page HTML — visible in view
 * source, in a shared screenshot, in the browser's history, and in the
 * `Referer` header of every outbound link on the page.
 *
 * So the page reads it once, moves it into an httpOnly cookie, and redirects to
 * a clean URL. After that first hop the token exists only in a cookie the
 * browser will not hand to JavaScript and will not send cross-site.
 *
 * Scoped to the tracking path so it is never attached to any other request, and
 * short-lived because a guest order is something you check a few times, not a
 * standing credential.
 */
const COOKIE = 'bazario_track';
const MAX_AGE = 60 * 60 * 24 * 30;

export async function rememberGuestToken(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/orders/track',
    maxAge: MAX_AGE,
  });
}

export async function readGuestToken(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

export async function forgetGuestToken() {
  (await cookies()).delete({ name: COOKIE, path: '/orders/track' });
}
