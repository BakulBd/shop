import 'server-only';

/**
 * The email provider contract.
 *
 * Same shape as payments, for the same reason: the queue, the templates and the
 * cron talk to this and never to a named service, so switching from Resend to
 * SES to a plain SMTP relay is one file.
 */
export interface OutgoingEmail {
  to: string;
  toName?: string | null;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface SendResult {
  ok: boolean;
  /** The provider's own message id, kept for tracing a complaint back. */
  reference?: string;
  error?: string;
  /**
   * Whether retrying could plausibly work. A malformed address never will;
   * a rate limit or a 503 usually does.
   */
  retryable?: boolean;
}

export interface EmailProvider {
  readonly id: string;
  isConfigured(): boolean;
  send(email: OutgoingEmail): Promise<SendResult>;
}
