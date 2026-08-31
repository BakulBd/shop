import 'server-only';

import { createClient as createSupabaseClient } from '@supabase/supabase-js';

/**
 * Cookie-free anon client.
 *
 * The cookie-bound server client forces dynamic rendering, which is wrong for
 * things like the sitemap that only ever read public data. This client carries
 * no session, so RLS treats it exactly as an anonymous visitor and the route
 * can be statically generated and revalidated.
 */
export function createPublicClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
