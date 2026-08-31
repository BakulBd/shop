import 'server-only';

import { createClient as createSupabaseClient } from '@supabase/supabase-js';

/**
 * Service-role client. Bypasses Row Level Security entirely.
 *
 * `server-only` makes importing this from a Client Component a build error, so
 * the key can never reach a browser bundle.
 *
 * Use it ONLY where RLS genuinely cannot express the requirement — currently:
 *   * reading auth.users metadata for the admin user list,
 *   * deleting orphaned storage objects after a failed upload.
 *
 * Everything else must go through the anon-key client so the database, not the
 * application, decides who can see what.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not configured. This operation requires elevated access.',
    );
  }

  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
