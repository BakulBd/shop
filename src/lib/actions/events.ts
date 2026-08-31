'use server';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';

/**
 * Commerce event recording.
 *
 * A thin, deliberately narrow surface: the caller says what happened and to
 * which entity, and `record_event()` in the database fills in who and which
 * shop. It cannot forge a user id, and the event type is an enum, so this is
 * not a general-purpose logging endpoint.
 *
 * Failures are swallowed on purpose — analytics must never break a page.
 */
export async function recordEvent(
  type:
    | 'product.viewed'
    | 'product.searched'
    | 'search.no_results'
    | 'cart.item_added'
    | 'cart.viewed'
    | 'checkout.started'
    | 'wishlist.added',
  options: {
    entityType?: 'product' | 'shop' | 'category';
    entityId?: string;
    sessionId?: string;
    value?: number;
    metadata?: Record<string, unknown>;
  } = {},
): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.rpc('record_event', {
      p_type: type,
      p_entity_type: options.entityType ?? null,
      p_entity_id: options.entityId ?? null,
      p_session_id: options.sessionId ?? null,
      p_value: options.value ?? null,
      p_metadata: options.metadata ?? {},
    });
  } catch (error) {
    logError('events.record', error);
  }
}
