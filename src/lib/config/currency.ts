/**
 * Currency formatting.
 *
 * One place decides how money renders. The defaults come from the environment;
 * the live values come from the `currency` row in the `settings` table, which
 * admins edit at /admin/settings. Nothing else in the app formats money.
 */
export interface CurrencyConfig {
  code: string;
  symbol: string;
  locale: string;
  position: 'prefix' | 'suffix';
  decimals: number;
}

export const defaultCurrency: CurrencyConfig = {
  code: process.env.NEXT_PUBLIC_CURRENCY_CODE || 'BDT',
  symbol: process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '৳',
  locale: process.env.NEXT_PUBLIC_CURRENCY_LOCALE || 'en-BD',
  position: 'prefix',
  decimals: 0,
};

export function formatMoney(
  amount: number | string | null | undefined,
  currency: CurrencyConfig = defaultCurrency,
): string {
  const value = typeof amount === 'string' ? Number(amount) : (amount ?? 0);
  if (!Number.isFinite(value)) return `${currency.symbol}0`;

  let body: string;
  try {
    body = new Intl.NumberFormat(currency.locale, {
      minimumFractionDigits: currency.decimals,
      maximumFractionDigits: currency.decimals,
    }).format(value);
  } catch {
    body = value.toFixed(currency.decimals);
  }

  return currency.position === 'suffix' ? `${body}${currency.symbol}` : `${currency.symbol}${body}`;
}

/** Compact form for dashboard tiles: ৳1.2M */
export function formatMoneyCompact(
  amount: number | null | undefined,
  currency: CurrencyConfig = defaultCurrency,
): string {
  const value = amount ?? 0;
  try {
    return `${currency.symbol}${new Intl.NumberFormat(currency.locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value)}`;
  } catch {
    return formatMoney(value, currency);
  }
}

export function formatNumber(value: number | null | undefined, locale = defaultCurrency.locale) {
  try {
    return new Intl.NumberFormat(locale).format(value ?? 0);
  } catch {
    return String(value ?? 0);
  }
}
