import 'server-only';

/**
 * The payment provider contract.
 *
 * Checkout, the webhook route and the return page all talk to this interface
 * and never to a named gateway. Adding one means writing a file in
 * `src/lib/payments/providers/` and registering it — no schema change, no
 * change to any page.
 *
 * The division of responsibility is deliberate and is where the safety lives:
 *
 *   The **adapter** knows the gateway. It speaks its HTTP, holds its key, and
 *   proves a callback is genuine. It never decides whether an order is paid.
 *
 *   The **database** decides. `settle_payment()` re-reads the order total and
 *   refuses a callback whose amount disagrees with it. An adapter that is
 *   compromised, or simply wrong, can therefore cause a rejected settlement —
 *   not a free order.
 */

/** What the shopper is paying for. Built by `begin_payment()` in the database. */
export interface PaymentIntent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  /** Authoritative, read from `orders.total`. Never supplied by the browser. */
  amount: number;
  currency: string;
  attempts: number;
  customer: { name: string | null; email: string | null; phone: string | null };
  /** Where the gateway should send the shopper back to. Absolute URLs. */
  returnUrl: string;
  cancelUrl: string;
  webhookUrl: string;
}

/** What the gateway gave us in exchange. */
export interface PaymentSession {
  /** The gateway's own identifier for this attempt. Stored as `provider_ref`. */
  reference: string;
  /** The hosted page to send the shopper to. */
  checkoutUrl: string;
  expiresAt?: Date;
  /** Kept verbatim for reconciliation. Never parsed for decisions. */
  raw?: Record<string, unknown>;
}

/** A settlement claim, extracted from a callback that has already been proven genuine. */
export interface PaymentCallback {
  reference: string;
  status: 'paid' | 'failed' | 'pending';
  /**
   * What the gateway says was paid. Passed to the database, which compares it
   * against the order and refuses a mismatch. Treated as a claim throughout.
   */
  amount: number | null;
  currency?: string | null;
  transactionId?: string | null;
  fee?: number | null;
  raw: Record<string, unknown>;
}

export interface RefundResult {
  ok: boolean;
  reference?: string;
  message?: string;
}

export interface PaymentProvider {
  readonly id: string;
  readonly label: string;
  /** Shown in checkout. */
  readonly description: string;
  /** True when the gateway takes over the browser with a hosted page. */
  readonly redirects: boolean;

  /** Whether the keys this adapter needs are actually present. */
  isConfigured(): boolean;

  /** Opens a payment attempt with the gateway. */
  createSession(intent: PaymentIntent): Promise<PaymentSession>;

  /**
   * Proves a webhook came from the gateway and extracts the claim.
   *
   * Throws `PaymentVerificationError` when it cannot. Returning `null` is not
   * an option: an unverifiable callback must never be mistaken for a benign
   * "nothing to do".
   */
  verifyWebhook(request: {
    rawBody: string;
    headers: Headers;
  }): Promise<PaymentCallback>;

  /**
   * Asks the gateway directly what happened, rather than believing a callback.
   *
   * Used on the return page and by reconciliation. A gateway that loses a
   * webhook is common; one that lies to a signed server-to-server query is not.
   */
  verifyPayment?(reference: string): Promise<PaymentCallback>;

  refund?(reference: string, amount: number): Promise<RefundResult>;
}

/** Raised when a callback cannot be proven genuine. Always answered with a 4xx. */
export class PaymentVerificationError extends Error {
  constructor(
    message: string,
    readonly reason: 'bad_signature' | 'malformed' | 'unsupported',
  ) {
    super(message);
    this.name = 'PaymentVerificationError';
  }
}

/** Raised when the gateway itself fails. Worth retrying; never a silent success. */
export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}
