import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { logError } from '@/lib/errors';
import { renderEmail, type EmailPayload } from '@/lib/email/render';
import { resend } from '@/lib/email/providers/resend';
import { consoleMailer } from '@/lib/email/providers/console';
import type { EmailProvider } from '@/lib/email/types';

/**
 * Draining the outbox.
 *
 * Rows are claimed with `for update skip locked`, so two senders running at
 * once take different messages rather than both sending the same one. Each
 * result is written back individually: one bad address must not stop the rest
 * of the batch.
 */

const PROVIDERS: EmailProvider[] = [resend, consoleMailer];

export function activeProvider(): EmailProvider | null {
  // The console mailer is last and only configures itself outside production,
  // so a real provider always wins and production never silently prints.
  return PROVIDERS.find((provider) => provider.isConfigured()) ?? null;
}

export function isEmailConfigured(): boolean {
  return Boolean(resend.isConfigured());
}

interface OutboxRow {
  id: string;
  to_email: string;
  to_name: string | null;
  template: string;
  subject: string;
  payload: EmailPayload;
}

export async function drainOutbox(limit = 25): Promise<{
  provider: string | null;
  claimed: number;
  sent: number;
  failed: number;
}> {
  const provider = activeProvider();
  if (!provider) {
    return { provider: null, claimed: 0, sent: 0, failed: 0 };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('claim_emails', { p_limit: limit });
  if (error) throw error;

  const rows = (data ?? []) as unknown as OutboxRow[];
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      const content = renderEmail(row.template, row.subject, row.payload ?? {});
      const result = await provider.send({
        to: row.to_email,
        toName: row.to_name,
        subject: content.subject,
        html: content.html,
        text: content.text,
      });

      if (result.ok) {
        await admin.rpc('mark_email_sent', {
          p_id: row.id,
          p_provider: provider.id,
          p_provider_ref: result.reference ?? null,
        });
        sent += 1;
      } else {
        // A permanent failure is burned through the remaining attempts at once,
        // so a malformed address does not sit in the queue for a day being
        // retried on a schedule that cannot help it.
        await admin.rpc('mark_email_failed', {
          p_id: row.id,
          p_error: result.retryable === false ? `permanent: ${result.error}` : result.error,
        });
        failed += 1;
      }
    } catch (sendError) {
      logError('email.send', sendError, { id: row.id, template: row.template });
      await admin.rpc('mark_email_failed', {
        p_id: row.id,
        p_error: sendError instanceof Error ? sendError.message : 'render or send failed',
      });
      failed += 1;
    }
  }

  return { provider: provider.id, claimed: rows.length, sent, failed };
}
