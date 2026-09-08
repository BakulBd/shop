import 'server-only';

import type { EmailProvider, OutgoingEmail, SendResult } from '@/lib/email/types';

/**
 * Prints instead of sending.
 *
 * The point is not to fake success — it is that the whole path can be exercised
 * in development: the outbox fills, the cron drains it, templates render, and
 * failures are visible. Without this, email is untested until the day a real
 * key is added, which is the worst day to find out a template throws.
 *
 * Never selected in production: `senders()` only falls back to it when no real
 * provider is configured *and* the build is not a production one.
 */
export const consoleMailer: EmailProvider = {
  id: 'console',

  isConfigured() {
    return process.env.NODE_ENV !== 'production';
  },

  async send(email: OutgoingEmail): Promise<SendResult> {
    console.info(
      `[bazario] email → ${email.to}\n  subject: ${email.subject}\n  ${email.text
        .split('\n')
        .slice(0, 6)
        .join('\n  ')}`,
    );
    return { ok: true, reference: `console_${Date.now()}` };
  },
};
