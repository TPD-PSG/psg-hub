// Finance summary front page (13 Dec 2026): the headline sums, from plain rows so tests can check them.
const r2 = (n: number) => Math.round(n * 100) / 100;

export type OpenSale = { net: number; vat: number; paid: number; due: Date | null };
export type OpenBill = { net: number; vat: number; paid: number; due: Date | null };

/** Owed to us (and how much is overdue), and bills due to pay within 7 days (overdue included). */
export function headline(sales: OpenSale[], bills: OpenBill[], today: Date) {
  const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const week = new Date(day.getTime() + 7 * 86400000);
  const left = (x: OpenSale | OpenBill) => r2(x.net + x.vat - x.paid);
  let owed = 0, overdue = 0, overdueCount = 0, toPay = 0, toPayCount = 0;
  for (const s of sales) {
    const l = left(s); if (l <= 0) continue;
    owed += l;
    if (s.due && s.due < day) { overdue += l; overdueCount++; }
  }
  for (const b of bills) {
    const l = left(b); if (l <= 0) continue;
    if (b.due && b.due <= week) { toPay += l; toPayCount++; }
  }
  return { owed: r2(owed), overdue: r2(overdue), overdueCount, toPay: r2(toPay), toPayCount };
}

/** When a calendar quarter's VAT return is due: a month and seven days after it ends. */
export function vatDue(quarterEnd: string): string {
  const [y, m] = quarterEnd.split("-").map(Number);
  const d = new Date(Date.UTC(y, m + 1, 7)); // m is 1-based: Date.UTC(y, m + 1) is two months on, i.e. a month after the quarter-end month
  return d.toISOString().slice(0, 10);
}
