import 'server-only';

import { siteConfig } from '@/lib/config/site';

/**
 * Email templates.
 *
 * Hand-written HTML with inline styles, and no framework. Mail clients are not
 * browsers: Gmail strips `<style>` blocks, Outlook renders through Word, and
 * anything relying on flexbox or CSS variables degrades to unstyled text. A
 * table-based layout with inline styles is the boring answer that actually
 * arrives looking right.
 *
 * Every template also produces a plain-text part. It is not decoration —
 * plenty of clients prefer it, and a message with no text alternative scores
 * worse with spam filters.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/** Anything interpolated into HTML is escaped. Order data is user-supplied. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function absolute(link: string | null | undefined): string {
  if (!link) return siteConfig.url;
  return link.startsWith('http') ? link : `${siteConfig.url}${link}`;
}

/**
 * The shell every message shares.
 *
 * Colours are literal because a mail client has no access to our CSS
 * variables — this is the one place in the codebase where the palette is
 * duplicated, and it is duplicated on purpose.
 */
function layout({
  title,
  body,
  ctaLabel,
  ctaHref,
  footnote,
}: {
  title: string;
  body: string;
  ctaLabel?: string;
  ctaHref?: string;
  footnote?: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f2ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <!-- Preheader: the grey line clients show beside the subject. -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(title)}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e2dc;">

        <tr><td style="background:#12564f;padding:20px 28px;">
          <span style="color:#fdfcfa;font-size:18px;font-weight:700;letter-spacing:-0.02em;">
            ${esc(siteConfig.name)}
          </span>
        </td></tr>

        <tr><td style="padding:28px;">
          <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#14181a;font-weight:700;">
            ${esc(title)}
          </h1>
          <div style="font-size:15px;line-height:1.6;color:#3d4548;">${body}</div>

          ${
            ctaLabel && ctaHref
              ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 4px;">
                   <tr><td style="background:#12564f;border-radius:8px;">
                     <a href="${esc(ctaHref)}" style="display:inline-block;padding:12px 22px;color:#fdfcfa;text-decoration:none;font-size:15px;font-weight:600;">
                       ${esc(ctaLabel)}
                     </a>
                   </td></tr>
                 </table>`
              : ''
          }
        </td></tr>

        <tr><td style="padding:18px 28px;background:#faf9f7;border-top:1px solid #e5e2dc;">
          <p style="margin:0;font-size:12px;line-height:1.5;color:#6b7478;">
            ${footnote ? `${esc(footnote)}<br><br>` : ''}
            You are receiving this because of an order or account activity on
            <a href="${esc(siteConfig.url)}" style="color:#12564f;">${esc(siteConfig.name)}</a>.
            <br>Manage what we send you in your
            <a href="${esc(siteConfig.url)}/account/privacy" style="color:#12564f;">privacy settings</a>.
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export interface EmailPayload {
  title?: string;
  message?: string;
  link?: string;
  order_id?: string;
  order_number?: string;
  amount?: number | string;
  status?: string;
  [key: string]: unknown;
}

/**
 * Renders a queued row.
 *
 * The payload was resolved when the message was queued, so this never touches
 * the database: an email about an order says what was true when it was sent.
 */
export function renderEmail(
  template: string,
  subject: string,
  payload: EmailPayload,
): EmailContent {
  const message = String(payload.message ?? '');
  const href = absolute(payload.link);

  const cta = (() => {
    switch (template) {
      case 'order.update':
        return { label: 'View your order', href };
      case 'payment.update':
        return { label: 'View your order', href };
      case 'shop.update':
        return { label: 'Open your dashboard', href };
      default:
        return { label: `Go to ${siteConfig.name}`, href };
    }
  })();

  const detail = payload.order_number
    ? `<p style="margin:16px 0 0;padding:12px 14px;background:#faf9f7;border-radius:8px;font-size:14px;color:#3d4548;">
         Order <strong style="color:#14181a;">${esc(payload.order_number)}</strong>
         ${payload.amount ? ` &middot; ${esc(payload.amount)}` : ''}
       </p>`
    : '';

  const html = layout({
    title: subject,
    body: `<p style="margin:0;">${esc(message)}</p>${detail}`,
    ctaLabel: cta.label,
    ctaHref: cta.href,
    footnote:
      template === 'payment.update'
        ? 'Payment status is always confirmed against our own records, never from a link in an email.'
        : undefined,
  });

  const text = [
    subject,
    '',
    message,
    payload.order_number ? `\nOrder ${payload.order_number}` : '',
    '',
    `${cta.label}: ${cta.href}`,
    '',
    `${siteConfig.name} — ${siteConfig.url}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}
