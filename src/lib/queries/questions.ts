import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';

export interface VendorQuestion {
  id: string;
  body: string;
  answer: string | null;
  status: 'pending' | 'published' | 'rejected';
  answered_at: string | null;
  created_at: string;
  product: { id: string; name: string; slug: string } | null;
}

/**
 * The shop's question queue. RLS scopes it to the caller's own shop, so there
 * is no shop id to pass and no way to ask for someone else's.
 */
export async function listVendorQuestions(limit = 100): Promise<VendorQuestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('product_questions')
    .select('id, body, answer, status, answered_at, created_at, product:products(id, name, slug)')
    // Unanswered first: this is a work queue, not an archive.
    .order('answer', { ascending: true, nullsFirst: true })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    logError('queries.listVendorQuestions', error);
    return [];
  }
  return (data ?? []) as unknown as VendorQuestion[];
}
