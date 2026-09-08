import 'server-only';

import type { EmailProvider, OutgoingEmail, SendResult } from '@/lib/email/types';

/**
 * Resend.
 *
 * Chosen as the default because it needs one API key and no DNS work to start
 * sending to your own address, which is the difference between transactional
 * email being configured on day one and being a permanent TODO.
 */
export const resend: EmailProvider = {
  id: 'resend',

  isConfigured() {
    return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  },

  async send(email: OutgoingEmail): Promise<SendResult> {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM,
          to: [email.toName ? `${email.toName} <${email.to}>` : email.to],
          subject: email.subject,
          html: email.html,
          text: email.text,
          reply_to: email.replyTo ?? process.env.EMAIL_REPLY_TO ?? undefined,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      const body = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };

      if (!response.ok) {
        return {
          ok: false,
          error: body.message ?? `Resend returned ${response.status}`,
          // 4xx means the message itself is wrong; retrying sends the same
          // broken thing again. 429 and 5xx are worth another go.
          retryable: response.status === 429 || response.status >= 500,
        };
      }

      return { ok: true, reference: body.id };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Could not reach Resend.',
        retryable: true,
      };
    }
  },
};
