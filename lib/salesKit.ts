// The kit picker on sales quotes (5 Dec 2026): turn a pick into quote lines. Two sources:
//  - PSG Rentals hire kit: priced at the product's day/week rate for the days typed (the same rule
//    as a hire), with its accessories as free lines under it ("+ name, included", price hidden).
//  - The quote company's own stock: our cost from the stock list, priced at cost + the markup.
// Nothing is held or booked out from a sales quote; this only writes the lines. Kept free of React
// and the database so tests can check it.
import { rateFor } from "./rentals.ts";

export type SalesLine = {
  section: string; description: string; quantity: number; unit: string;
  unitCost: number; unitPrice: number; kind: "material" | "labour" | "misc"; hidePrice: boolean;
};
export type HireKit = { id: number; name: string; dayRate: number | null; weekRate: number | null; accessories?: { productId: number; quantity: number }[] };
export type StockKit = { id: number; name: string; unit: string; unitCost: number | null };

const r2 = (n: number) => Math.round(n * 100) / 100;
const clampQty = (n: number) => Math.max(1, Math.min(10_000, Math.round(n) || 1));
export const clampDays = (n: number) => Math.max(1, Math.min(365, Math.round(n) || 1));
const daysText = (d: number) => `${d} day${d === 1 ? "" : "s"}`;

/** A hire product (and its accessories) as quote lines: so many, for so many days. */
export function hireKitLines(p: HireKit, quantity: number, days: number, nameOf: (productId: number) => string | null, section: string): SalesLine[] {
  const n = clampQty(quantity), d = clampDays(days);
  const main: SalesLine = { section, description: `${p.name} (hire, ${daysText(d)})`, quantity: n, unit: "each", unitCost: 0, unitPrice: rateFor(d, p.dayRate, p.weekRate), kind: "misc", hidePrice: false };
  const accs = (p.accessories ?? []).filter(a => a.productId !== p.id).flatMap(a => {
    const name = nameOf(a.productId);
    return name ? [{ section, description: `+ ${name}, included`, quantity: Math.min(10_000, a.quantity * n), unit: "each", unitCost: 0, unitPrice: 0, kind: "misc" as const, hidePrice: true }] : [];
  });
  return [main, ...accs];
}

/** A stock item as a quote line: our cost, priced at cost + markup %. */
export function stockLine(s: StockKit, quantity: number, markupPct: number, section: string): SalesLine {
  const cost = s.unitCost ?? 0;
  return { section, description: s.name, quantity: Math.max(0.01, Math.min(1e6, quantity || 1)), unit: s.unit || "each", unitCost: cost, unitPrice: r2(cost * (1 + (Number(markupPct) || 0) / 100)), kind: "material", hidePrice: false };
}
