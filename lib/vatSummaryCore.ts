// VAT return summary (13 Dec 2026): the HMRC boxes from the Hub's own records for a period, on the
// invoice basis (sales and purchase invoices by their date, paid expenses by their date). Sage 50 is still
// the record the return is filed from: this is to check Sage's figures against. Free of the database so
// the tests can check the sums.
const r2 = (n: number) => Math.round(n * 100) / 100;

export type VatIn = {
  sales: { net: number; vat: number; credit: boolean }[];
  purchases: { net: number; vat: number; credit: boolean }[];
  expenses: { net: number; vat: number }[];
  /** Bad debts written off with VAT relief in the period (their VAT share is reclaimed). */
  reliefs: { vat: number }[];
};
export type VatBoxes = { box1: number; box2: number; box3: number; box4: number; box5: number; box6: number; box7: number; box8: number; box9: number;
  parts: { salesVat: number; creditVat: number; purchaseVat: number; expenseVat: number; reliefVat: number } };

const sum = <T,>(xs: T[], f: (x: T) => number) => r2(xs.reduce((s, x) => s + f(x), 0));
const signed = (x: { credit: boolean }, n: number) => x.credit ? -n : n;

export function vatBoxes(i: VatIn): VatBoxes {
  const salesVat = sum(i.sales.filter(x => !x.credit), x => x.vat);
  const creditVat = sum(i.sales.filter(x => x.credit), x => x.vat);
  const box1 = r2(salesVat - creditVat);
  const purchaseVat = sum(i.purchases, x => signed(x, x.vat));
  const expenseVat = sum(i.expenses, x => x.vat);
  const reliefVat = sum(i.reliefs, x => x.vat);
  const box4 = r2(purchaseVat + expenseVat + reliefVat);
  const box3 = box1; // box 2 (EU acquisitions, Northern Ireland only) isn't used
  return {
    box1, box2: 0, box3, box4, box5: r2(box3 - box4),
    box6: Math.round(sum(i.sales, x => signed(x, x.net))), // HMRC: boxes 6–9 in whole pounds
    box7: Math.round(r2(sum(i.purchases, x => signed(x, x.net)) + sum(i.expenses, x => x.net))),
    box8: 0, box9: 0,
    parts: { salesVat, creditVat, purchaseVat, expenseVat, reliefVat },
  };
}

/** The last complete calendar quarter before `now` (a starting point; the dates can be changed). */
export function lastQuarter(now = new Date()): { from: string; to: string } {
  const q = Math.floor(now.getUTCMonth() / 3);
  const y = q === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  const startM = q === 0 ? 9 : (q - 1) * 3;
  const from = new Date(Date.UTC(y, startM, 1)), to = new Date(Date.UTC(y, startM + 3, 0));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}
