import { NextResponse, type NextRequest } from 'next/server';

import { updateSession } from '@/lib/supabase/middleware';

/**
 * Session refresh + routing hints.
 *
 * This decides where to *send* people. It never decides what data they can
 * see — Row Level Security does that, independently, on every query. Bypassing
 * this middleware would only get an attacker a page that renders nothing.
 */
const PROTECTED_PREFIXES = ['/account', '/vendor', '/admin', '/checkout'];
const AUTH_PAGES = ['/login', '/register', '/forgot-password'];

export async function middleware(request: NextRequest) {
  const { response, supabase, user } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (user && AUTH_PAGES.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/account';
    url.search = '';
    return NextResponse.redirect(url);
  }

  // Role-aware redirects so nobody lands on a dashboard that will only 403.
  if (user && (pathname.startsWith('/admin') || pathname.startsWith('/vendor'))) {
    const { data } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .maybeSingle<{ role: string; status: string }>();

    if (data?.status && data.status !== 'active') {
      const url = request.nextUrl.clone();
      url.pathname = '/suspended';
      url.search = '';
      return NextResponse.redirect(url);
    }

    const role = data?.role;
    if (pathname.startsWith('/admin') && role !== 'admin' && role !== 'super_admin') {
      const url = request.nextUrl.clone();
      url.pathname = '/forbidden';
      url.search = '';
      return NextResponse.redirect(url);
    }
    if (
      pathname.startsWith('/vendor') &&
      !pathname.startsWith('/vendor/apply') &&
      role !== 'vendor' &&
      role !== 'admin' &&
      role !== 'super_admin'
    ) {
      const url = request.nextUrl.clone();
      url.pathname = '/vendor/apply';
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  return response;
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
