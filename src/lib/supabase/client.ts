'use client';

import { createBrowserClient } from '@supabase/ssr';

/**
 * Browser Supabase client.
 *
 * Only ever sees the anon key, so every request it makes is subject to Row
 * Level Security. There is deliberately no service-role path in this file.
 */
let cached: ReturnType<typeof createBrowserClient> | undefined;

export function createClient() {
  if (!cached) {
    cached = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return cached;
}
