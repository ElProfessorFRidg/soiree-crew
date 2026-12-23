/** About 50 euros in whole units of each currency: an order of magnitude, never used to convert. */
const BIG: Readonly<Record<string, number>> = {
  EUR: 50, USD: 50, GBP: 40, CHF: 50, CAD: 75, AUD: 80, NZD: 90,
  SEK: 550, NOK: 550, DKK: 375, ISK: 7_000,
  PLN: 200, CZK: 1_250, HUF: 20_000, RON: 250, BGN: 100, RSD: 6_000, UAH: 2_000, RUB: 4_500, TRY: 2_000, GEL: 150,
  MAD: 500, TND: 170, DZD: 7_000, EGP: 2_500, ZAR: 1_000, XOF: 33_000, XAF: 33_000,
  JPY: 8_000, KRW: 75_000, CNY: 380, HKD: 400, TWD: 1_700, SGD: 70, THB: 1_800, VND: 1_300_000, IDR: 850_000, INR: 4_500, AED: 200, ILS: 190,
  BRL: 300, MXN: 1_000, ARS: 60_000, COP: 220_000, CLP: 50_000, PEN: 190,
};
/** Any other currency: 50, or 5000 where money has no cents. */
const other = (currency: string) => (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits === 0 ? 5_000 : 50);

/** QOL-19: an amount (hundredths, like every amount) big enough to wait for the morning when the vault is closed. */
export function isBigExpense(amount: number, currency: string): boolean {
  return amount >= (BIG[currency] ?? other(currency)) * 100;
}
