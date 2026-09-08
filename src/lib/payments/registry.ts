import 'server-only';

import { siteConfig } from '@/lib/config/site';
import type { PaymentProvider } from '@/lib/payments/types';
import { pipraPay } from '@/lib/payments/providers/piprapay';
import { mockGateway } from '@/lib/payments/providers/mock';

/**
 * Payment provider registry.
 *
 * Checkout asks this what it may offer; the webhook route asks it who is
 * speaking. Nothing else in the application names a gateway.
 *
 * Cash on delivery is not in here on purpose. It is not a gateway — there is no
 * session to open, no callback to verify and no key to hold. It is settled by
 * `update_fulfillment_status()` when every shop has delivered, and treating it
 * as a provider would mean writing four methods that all throw.
 */

const providers: PaymentProvider[] = [pipraPay, mockGateway];

export function getPaymentProvider(id: string): PaymentProvider | undefined {
  return providers.find((provider) => provider.id === id);
}

/** Only providers whose keys are actually present. */
export function configuredProviders(): PaymentProvider[] {
  return providers.filter((provider) => provider.isConfigured());
}

export function registerPaymentProvider(provider: PaymentProvider) {
  const existing = providers.findIndex((p) => p.id === provider.id);
  if (existing >= 0) providers[existing] = provider;
  else providers.push(provider);
}

export interface PaymentMethodOption {
  id: string;
  label: string;
  description: string;
  available: boolean;
  redirects: boolean;
  /** Shown under a disabled option, so the reason is visible rather than implied. */
  unavailableReason?: string;
}

/**
 * What checkout offers, given the platform settings and which keys are set.
 *
 * An option that cannot work is shown disabled with the reason rather than
 * hidden: a shopper who expected to pay by card should find out why they
 * cannot, and an administrator should be able to see at a glance that a key is
 * missing.
 */
export function paymentMethodsFor(settings: {
  cod_enabled?: boolean;
  online_enabled?: boolean;
  provider?: string;
}): PaymentMethodOption[] {
  const options: PaymentMethodOption[] = [];

  options.push({
    id: 'cod',
    label: 'Cash on delivery',
    description: 'Pay the courier when your order arrives. No card needed.',
    available: settings.cod_enabled !== false,
    redirects: false,
    unavailableReason:
      settings.cod_enabled === false ? 'Cash on delivery is switched off.' : undefined,
  });

  for (const provider of providers) {
    // The mock gateway is only ever an option when it is genuinely enabled;
    // listing it as "unavailable" in production would just be noise.
    if (provider.id === 'mock' && !provider.isConfigured()) continue;

    const selected = !settings.provider || settings.provider === provider.id;
    const configured = provider.isConfigured();
    const enabled = settings.online_enabled === true;

    if (!selected) continue;

    options.push({
      id: provider.id,
      label: provider.label,
      description: provider.description,
      available: enabled && configured,
      redirects: provider.redirects,
      unavailableReason: !configured
        ? 'Not configured yet — an administrator needs to add the API key.'
        : !enabled
          ? 'Online payment is switched off in platform settings.'
          : undefined,
    });
  }

  return options;
}

/** Absolute callback URLs. Gateways reject relative ones. */
export function paymentUrls(providerId: string, orderId: string) {
  const base = siteConfig.url.replace(/\/$/, '');
  return {
    returnUrl: `${base}/checkout/payment/${orderId}`,
    cancelUrl: `${base}/checkout/payment/${orderId}?cancelled=1`,
    webhookUrl: `${base}/api/payments/${providerId}/webhook`,
  };
}
