import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';

/**
 * Type-ahead endpoint.
 *
 * Public data only, served through the anon key so RLS still applies. The RPC
 * caps its own result size; the cache header keeps repeat prefixes cheap.
 */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';

  if (query.length < 2 || query.length > 80) {
    return NextResponse.json({ suggestions: [] });
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('search_suggestions', {
      p_query: query,
      p_limit: 8,
    });
    if (error) throw error;

    return NextResponse.json(
      { suggestions: data ?? [] },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (error) {
    logError('api.search.suggest', error);
    return NextResponse.json({ suggestions: [] }, { status: 200 });
  }
}
