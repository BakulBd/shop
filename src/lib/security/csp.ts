import { NextResponse, type NextRequest } from 'next/server';

/**
 * Content Security Policy.
 *
 * The last line of defence: if a stored-XSS bug ever got past validation — a
 * product description, a review, a shop bio — this is what stops the injected
 * script from running or from phoning anything home.
 *
 * A per-request nonce is generated here and passed to the app on the request
 * headers, which is how Next.js knows to stamp it onto the scripts it injects.
 * Nothing else may execute. That is strictly stronger than the usual
 * `'unsafe-inline'` escape hatch, which permits exactly the attack the policy
 * exists to prevent.
 *
 * Two deliberate softenings, documented rather than quietly assumed:
 *
 *   `'unsafe-eval'` in development only — the React refresh runtime needs it,
 *   and it is absent from every production response.
 *
 *   `'unsafe-inline'` for styles. Tailwind compiles to a stylesheet, but React
 *   writes inline `style` attributes for things like image aspect ratios, and
 *   there is no nonce mechanism for those. An inline style cannot exfiltrate
 *   data the way an inline script can, so this is a real but much smaller
 *   concession.
 */

/** The one external origin the browser genuinely talks to. */
function supabaseOrigin(): string {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
      : '';
  } catch {
    return '';
  }
}

export function buildCsp(nonce: string, isDev: boolean): string {
  const supabase = supabaseOrigin();
  const supabaseWs = supabase.replace(/^https:/, 'wss:');

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],

    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      // A nonced script may load further scripts. Modern browsers honour this
      // and ignore the host list; older ones fall back to `'self'`.
      "'strict-dynamic'",
      ...(isDev ? ["'unsafe-eval'"] : []),
    ],

    // See the note above: inline styles cannot exfiltrate, inline scripts can.
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],

    // Product photography lives in Supabase Storage; `data:` and `blob:` cover
    // generated cards and client-side previews before upload.
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],

    'connect-src': [
      "'self'",
      ...(supabase ? [supabase, supabaseWs] : []),
      // No model provider appears here: the assistants are called from the
      // server, never the browser. If that ever changes, it belongs in this
      // list and nowhere else.
      ...(isDev ? ['ws:', 'http://localhost:*'] : []),
    ],

    'media-src': ["'self'", 'blob:', 'data:'],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],

    // Nothing on this marketplace embeds anything, and nothing may embed it.
    'frame-src': ["'none'"],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"],

    // A form that posts somewhere else is either a phish or a bug.
    'form-action': ["'self'"],
    'base-uri': ["'self'"],
  };

  const policy = Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');

  // `upgrade-insecure-requests` is meaningless on http://localhost and only
  // produces console noise there.
  return isDev ? policy : `${policy}; upgrade-insecure-requests`;
}

export interface CspContext {
  nonce: string;
  policy: string;
  /** The incoming request, with the nonce headers Next.js reads. */
  request: NextRequest;
}

/**
 * Generates the nonce and attaches it to the request *before* anything builds a
 * response — Next.js parses the nonce out of the request's own
 * `Content-Security-Policy` header, so setting it afterwards would be too late.
 */
export function prepareCsp(request: NextRequest): CspContext {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const policy = buildCsp(nonce, process.env.NODE_ENV !== 'production');

  request.headers.set('x-nonce', nonce);
  request.headers.set('Content-Security-Policy', policy);

  return { nonce, policy, request };
}

/** Puts the policy on an outgoing response. Returns it, so callers can chain. */
export function withCsp<T extends NextResponse>(response: T, csp: CspContext): T {
  response.headers.set('Content-Security-Policy', csp.policy);
  response.headers.set('x-nonce', csp.nonce);
  return response;
}
