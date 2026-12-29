import type { Currency } from './ledger.ts';

function formatsFor(currency: Currency, locale: string, axis: Intl.NumberFormatOptions) {
  // Whole rupiah are the norm, so ",00" is dropped there. Dollars always show cents.
  const base = { style: 'currency', currency, trailingZeroDisplay: currency === 'IDR' ? 'stripIfInteger' : 'auto' } as const;
  const plain = new Intl.NumberFormat(locale, base);
  const signed = new Intl.NumberFormat(locale, { ...base, signDisplay: 'exceptZero' });
  const short = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2, ...axis });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const whole = new Intl.NumberFormat(locale);
  return {
    money: (cents: number) => plain.format(cents / 100),
    signedMoney: (cents: number) => signed.format(cents / 100),
    axisMoney: (cents: number) => short.format(cents / 100),
    signedPercent: (ratio: number) => percent.format(ratio),
    count: (n: number) => `${whole.format(n)} ${n === 1 ? 'transaction' : 'transactions'}`,
  };
}
export type Formats = ReturnType<typeof formatsFor>;

export const FORMATS: Record<Currency, Formats> = {
  USD: formatsFor('USD', 'en-US', { style: 'currency', currency: 'USD' }),
  IDR: formatsFor('IDR', 'id-ID', {}), // "187,5 jt": there is no room for Rp on the axis.
};

const dateFormat = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
  return (date: string) => format.format(new Date(date + 'T00:00:00Z'));
};
export const fullDate = dateFormat({ day: 'numeric', month: 'short', year: 'numeric' });
export const dayMonth = dateFormat({ day: 'numeric', month: 'short' });
export const monthYear = dateFormat({ month: 'short', year: 'numeric' });
