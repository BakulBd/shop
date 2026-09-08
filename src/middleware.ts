import { NextResponse, type NextRequest } from 'next/server';

import { updateSession } from '@/lib/supabase/middleware';
import { prepareCsp, withCsp } from '@/lib/security/csp';

/**
 * Session refresh + routing hints.
 *
 * This decides where to *send* people. It never decides what data they can
 * see — Row Level Security does that, independently, on every query. Bypassing
 * this middleware would only get an attacker a page that renders nothing.
 */
/**
 * `/checkout` is deliberately absent: guests check out too, and the page itself
 * decides — serving the guest flow, or redirecting to sign-in when the
 * marketplace has switched guest checkout off. Bouncing them here would make
 * that setting unreachable.
 */
const PROTECTED_PREFIXES = ['/account', '/vendor', '/admin'];
const AUTH_PAGES = ['/login', '/register', '/forgot-password'];

export async function middleware(request: NextRequest) {
  // The nonce has to exist before any response is built: Next.js reads it off
  // the *request* to stamp onto the scripts it injects.
  const csp = prepareCsp(request);

  const { response, supabase, user } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  // Every branch below returns, so the policy is attached at each exit rather
  // than only at the end — a redirect carrying no CSP would be a hole in it.
  const redirect = (to: string, query = '') => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = query;
    return withCsp(NextResponse.redirect(url), csp);
  };

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );

  if (!user && isProtected) {
    return redirect('/login', `?next=${encodeURIComponent(pathname + search)}`);
  }

  if (user && AUTH_PAGES.includes(pathname)) {
    return redirect('/account');
  }

  // Role-aware redirects so nobody lands on a dashboard that will only 403.
  if (user && (pathname.startsWith('/admin') || pathname.startsWith('/vendor'))) {
    const { data } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .maybeSingle<{ role: string; status: string }>();

    if (data?.status && data.status !== 'active') {
      return redirect('/suspended');
    }

    const role = data?.role;
    if (pathname.startsWith('/admin') && role !== 'admin' && role !== 'super_admin') {
      return redirect('/forbidden');
    }
    if (
      pathname.startsWith('/vendor') &&
      !pathname.startsWith('/vendor/apply') &&
      role !== 'vendor' &&
      role !== 'admin' &&
      role !== 'super_admin'
    ) {
      return redirect('/vendor/apply');
    }
  }

  return withCsp(response, csp);
}

export const config = {
  matcher: [
    /*
     * Everything except static assets and image optimisation, so the auth
     * cookie is refreshed on real navigations only.
     */
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
};
