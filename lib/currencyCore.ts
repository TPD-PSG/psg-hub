// Invoices in another currency (13 Dec 2026, Toby: "sometimes, but not very often at all"). Every amount
// the Hub stores stays in pounds, so totals, reports, VAT and Sage are unchanged; an invoice just carries
// its currency and rate (units of it per £1). Finance type prices in that currency, which are turned into
// pounds on save; the client's PDF shows them in the currency again, with the VAT in sterling (HMRC asks
// for that on foreign-currency invoices).
export const CURRENCIES = { GBP: "£", EUR: "€", USD: "$" } as const;
export type Currency = keyof typeof CURRENCIES;
export const isCurrency = (v: unknown): v is Currency => typeof v === "string" && v in CURRENCIES;
const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;
/** A price in the currency → pounds (kept to 6 places so it turns back into the same price). */
export const toGbp = (x: number, rate: number) => round(x / rate, 6);
/** Pounds → the currency, to the penny/cent. */
export const fromGbp = (x: number, rate: number) => round(x * rate, 2);

/** The currency and rate from a form, checked. */
export function currencyOf(b: { currency?: unknown; exchangeRate?: unknown }): { currency: Currency; exchangeRate: number | null } | { error: string } {
  const currency = b.currency === undefined || b.currency === null || b.currency === "" ? "GBP" : b.currency;
  if (!isCurrency(currency)) return { error: "Pick pounds, euros or dollars" };
  if (currency === "GBP") return { currency, exchangeRate: null };
  const rate = Number(b.exchangeRate);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1000) return { error: `Put in the exchange rate: how many ${currency} to £1` };
  return { currency, exchangeRate: round(rate, 6) };
}

/** A form's body with its prices (typed in the invoice's currency) turned into pounds. Only when the
 *  form says so (foreignPrices), so nothing else sending pounds is ever converted. */
export function bodyInGbp<T extends { foreignPrices?: unknown; lines?: unknown; netAmount?: unknown; vatAmount?: unknown }>(b: T, c: { currency: Currency; exchangeRate: number | null }): T {
  if (!b.foreignPrices || c.currency === "GBP" || !c.exchangeRate) return b;
  const r = c.exchangeRate;
  const out = { ...b };
  if (Array.isArray(b.lines)) out.lines = b.lines.map((l: Record<string, unknown>) => ({ ...l, unitPrice: l.unitPrice === "" || l.unitPrice == null ? l.unitPrice : toGbp(Number(l.unitPrice), r) }));
  if (b.netAmount !== undefined && b.netAmount !== "") out.netAmount = round(Number(b.netAmount) / r, 2);
  if (b.vatAmount !== undefined && b.vatAmount !== "") out.vatAmount = round(Number(b.vatAmount) / r, 2);
  return out;
}
