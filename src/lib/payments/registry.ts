/**
 * Payment provider registry.
 *
 * Checkout talks to this list, never to a specific provider. Adding Stripe,
 * SSLCommerz, bKash or anything else means:
 *   1. add an entry here,
 *   2. implement `PaymentProvider` in a sibling file,
 *   3. allow the id in `place_order()` (migration 0009) and the checkout schema.
 *
 * Nothing else in the application needs to change, and no card data ever
 * touches our database — providers return a token or a redirect URL.
 */

export interface PaymentMethodOption {
  id: string;
  label: string;
  description: string;
  available: boolean;
  /** true when the provider takes over the browser (redirect / hosted page). */
  redirects: boolean;
}

export interface PaymentIntent {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: string;
}

export interface PaymentResult {
  status: 'pending' | 'paid' | 'failed';
  transactionId?: string;
  redirectUrl?: string;
  failureReason?: string;
}

export interface PaymentProvider {
  id: string;
  createPayment(intent: PaymentIntent): Promise<PaymentResult>;
  /** Verifies a provider callback. MUST validate the signature, never trust the body. */
  verifyWebhook(payload: unknown, signature: string | null): Promise<PaymentResult & { orderId: string }>;
  refund(transactionId: string, amount: number): Promise<PaymentResult>;
}

/** Cash on delivery: the order is created immediately, settled on delivery. */
export const cashOnDelivery: PaymentProvider = {
  id: 'cod',
  async createPayment() {
    return { status: 'pending' };
  },
  async verifyWebhook() {
    throw new Error('Cash on delivery does not use webhooks.');
  },
  async refund() {
    return { status: 'failed', failureReason: 'Cash on delivery is settled offline.' };
  },
};

const providers = new Map<string, PaymentProvider>([[cashOnDelivery.id, cashOnDelivery]]);

export function getPaymentProvider(id: string): PaymentProvider | undefined {
  return providers.get(id);
}

export function registerPaymentProvider(provider: PaymentProvider) {
  providers.set(provider.id, provider);
}

/**
 * What checkout offers. Unavailable entries are shown but disabled, so the
 * roadmap is visible without pretending the button works.
 */
export const paymentMethods: PaymentMethodOption[] = [
  {
    id: 'cod',
    label: 'Cash on delivery',
    description: 'Pay the courier when your order arrives. No card needed.',
    available: true,
    redirects: false,
  },
  {
    id: 'card',
    label: 'Card payment',
    description: 'Visa, Mastercard and Amex. Enable by registering a card provider.',
    available: false,
    redirects: true,
  },
  {
    id: 'mobile',
    label: 'Mobile wallet',
    description: 'bKash, Nagad and Rocket. Enable by registering a wallet provider.',
    available: false,
    redirects: true,
  },
];

export function availablePaymentMethods(): PaymentMethodOption[] {
  return paymentMethods.filter((m) => m.available || !m.available);
}
