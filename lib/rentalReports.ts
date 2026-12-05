// Rentals & Crew reports (3 Dec 2026): kit use, revenue, margin and crew over a period. Kept free of
// the database so tests can check the sums. A hire's money counts in the month its kit goes out:
// confirmed, out and returned hires as revenue, quotes as pipeline (cancelled ones not at all).
import { jobPay, jobCharge } from "./crewRun.ts";
import { hireTotals, datedLines, ourShare, dayOf, NO_CATEGORY, type PricedLine, type SectionDates } from "./rentals.ts";

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
export const COUNTED = ["confirmed", "out", "returned"];
export const monthOf = (d: Date | string) => new Date(d).toISOString().slice(0, 7);

export type ReportHire = {
  id: number; number: string; title: string; status: string; clientName: string | null; outDate: Date | string; returnDate: Date | string;
  chargeDays: number | null; discountPct: number | null; vatRate: number;
  lines: (PricedLine & { productId: number; sectionId: number | null })[];
  charges: { quantity: number; unitPrice: number; unitCost: number | null; sectionId: number | null; crewJobId: number | null }[];
  sections: SectionDates[]; subHires: { productId: number | null; quantity: number; cost: number | null; sectionId: number | null }[];
  /** Travel and stay (hotels, travel, mileage, per diems, expenses): what each costs us. */
  costs?: { quantity: number; unitCost: number; sectionId: number | null }[];
};
export type ReportProduct = { id: number; name: string; category: string | null; replacementCost: number | null; owned: number };
export type ReportRepair = { hireId: number | null; productId: number; cost: number | null; createdAt: Date | string };
export type ReportBooking = { crewId: number; crewName: string; hireId: number; date: Date | string; payRate: number | null; payUnit: string; hours: number | null; chargeRate: number | null; runDays?: string | null };

/** Days of [a, b] inside [from, to], counting both ends (0 if they don't meet). */
export function daysWithin(a: Date | string, b: Date | string, from: Date | string, to: Date | string) {
  const s = Math.max(dayOf(a), dayOf(from)), e = Math.min(dayOf(b), dayOf(to));
  return e < s ? 0 : Math.round((e - s) / DAY) + 1;
}

/** What one booked person costs us for the job (hourly × hours, else the day or job rate). */
export const payOf = (b: { payRate: number | null; payUnit: string; hours: number | null; runDays?: string | null }) => jobPay(b) ?? 0;

export function rentalReports(input: { from: Date | string; to: Date | string; hires: ReportHire[]; products: ReportProduct[]; repairs: ReportRepair[]; bookings: ReportBooking[] }) {
  const { from, to } = input;
  const periodDays = daysWithin(from, to, from, to);
  const inPeriod = (d: Date | string) => dayOf(d) >= dayOf(from) && dayOf(d) <= dayOf(to);
  const product = new Map(input.products.map(p => [p.id, p]));
  const repairsByHire = new Map<number, number>();
  for (const r of input.repairs) if (r.hireId != null && r.cost) repairsByHire.set(r.hireId, (repairsByHire.get(r.hireId) ?? 0) + r.cost);

  // ── Each hire's money (counted ones and quotes, by their out date) ────────────────────────
  const priced = input.hires.filter(h => inPeriod(h.outDate) && (COUNTED.includes(h.status) || h.status === "quote")).map(h => {
    const t = hireTotals(h);
    const off = 1 - Math.min(100, Math.max(0, h.discountPct ?? 0)) / 100; // the hire's discount, shared by its lines
    const kitBy = h.lines.map((l, i) => ({ productId: l.productId, amount: r2(t.priced[i].amount * off) }));
    const crew = r2(h.charges.filter(c => c.crewJobId != null).reduce((a, c) => a + c.quantity * c.unitPrice, 0));
    const repairs = r2(repairsByHire.get(h.id) ?? 0);
    const cost = r2(t.cost + repairs);
    const subHireCost = r2(h.subHires.reduce((a, s) => a + (s.cost ?? 0), 0));
    const travel = r2((h.costs ?? []).reduce((a, c) => a + c.quantity * c.unitCost, 0));
    return { h, net: t.net, kitBy, crew, other: r2(t.charges - crew), cost, chargeCost: r2(t.cost - subHireCost - travel), subHireCost, travel, repairs, counted: COUNTED.includes(h.status) };
  });
  const counted = priced.filter(p => p.counted), quotes = priced.filter(p => !p.counted);

  // ── Revenue: by month, client and category; quotes as pipeline ───────────────────────────
  const months: string[] = [];
  for (let d = new Date(`${monthOf(from)}-01T00:00:00Z`); monthOf(d) <= monthOf(to); d.setUTCMonth(d.getUTCMonth() + 1)) months.push(monthOf(d));
  const byMonth = months.map(m => {
    const c = counted.filter(p => monthOf(p.h.outDate) === m), q = quotes.filter(p => monthOf(p.h.outDate) === m);
    const net = r2(c.reduce((a, p) => a + p.net, 0)), cost = r2(c.reduce((a, p) => a + p.cost, 0));
    return { month: m, hires: c.length, net, cost, margin: r2(net - cost), marginPct: pct(net - cost, net), pipeline: r2(q.reduce((a, p) => a + p.net, 0)), quotes: q.length };
  });
  const clients = new Map<string, { client: string; hires: number; net: number; cost: number }>();
  for (const p of counted) {
    const k = p.h.clientName?.trim() || "No client named";
    const x = clients.get(k) ?? { client: k, hires: 0, net: 0, cost: 0 };
    x.hires++; x.net += p.net; x.cost += p.cost; clients.set(k, x);
  }
  const byClient = [...clients.values()].map(x => ({ ...x, net: r2(x.net), cost: r2(x.cost), margin: r2(x.net - x.cost), marginPct: pct(x.net - x.cost, x.net) })).sort((a, b) => b.net - a.net);
  const cats = new Map<string, number>();
  for (const p of counted) {
    for (const k of p.kitBy) { const c = product.get(k.productId)?.category || NO_CATEGORY; cats.set(c, (cats.get(c) ?? 0) + k.amount); }
    if (p.crew) cats.set("Crew", (cats.get("Crew") ?? 0) + p.crew);
    if (p.other) cats.set("Other charges", (cats.get("Other charges") ?? 0) + p.other);
  }
  const revenueNet = r2(counted.reduce((a, p) => a + p.net, 0));
  const byCategory = [...cats.entries()].map(([category, net]) => ({ category, net: r2(net), share: pct(net, revenueNet) })).sort((a, b) => b.net - a.net);

  // ── Margin, hire by hire ─────────────────────────────────────────────────────────────────
  const hires = counted.map(p => ({ id: p.h.id, number: p.h.number, title: p.h.title, client: p.h.clientName, outDate: p.h.outDate, status: p.h.status,
    net: p.net, charges: p.chargeCost, subHires: p.subHireCost, travel: p.travel, repairs: p.repairs, cost: p.cost, margin: r2(p.net - p.cost), marginPct: pct(p.net - p.cost, p.net) }))
    .sort((a, b) => dayOf(a.outDate) - dayOf(b.outDate));
  const cost = r2(counted.reduce((a, p) => a + p.cost, 0));

  // ── Kit use: unit-days booked in the period against unit-days owned ──────────────────────
  const booked = new Map<number, number>();
  for (const h of input.hires) {
    if (!COUNTED.includes(h.status)) continue;
    const ours = ourShare(h.lines, h.subHires); // what we sent of our own, after sub-hires
    for (const l of datedLines(h, ours)) {
      const d = daysWithin(l.outDate, l.returnDate, from, to);
      if (d && l.quantity > 0) booked.set(l.productId, (booked.get(l.productId) ?? 0) + d * l.quantity);
    }
  }
  const earned = new Map<number, number>();
  for (const p of counted) for (const k of p.kitBy) earned.set(k.productId, (earned.get(k.productId) ?? 0) + k.amount);
  const repairCost = new Map<number, number>();
  for (const r of input.repairs) if (r.cost && inPeriod(r.createdAt)) repairCost.set(r.productId, (repairCost.get(r.productId) ?? 0) + r.cost);
  const kit = input.products.map(p => {
    const days = booked.get(p.id) ?? 0, revenue = r2(earned.get(p.id) ?? 0), worth = (p.replacementCost ?? 0) * p.owned;
    return { productId: p.id, name: p.name, category: p.category || NO_CATEGORY, owned: p.owned, unitDays: days, use: pct(days, p.owned * periodDays),
      revenue, repairs: r2(repairCost.get(p.id) ?? 0), returnPct: worth > 0 ? pct(revenue, worth) : null, idle: p.owned > 0 && days === 0 };
  }).sort((a, b) => (b.use ?? -1) - (a.use ?? -1) || b.revenue - a.revenue);

  // ── Crew: who was booked on hires in the period ──────────────────────────────────────────
  const people = new Map<number, { crewId: number; name: string; jobs: number; hires: Set<number>; pay: number; charged: number }>();
  for (const b of input.bookings) {
    if (!inPeriod(b.date)) continue;
    const x = people.get(b.crewId) ?? { crewId: b.crewId, name: b.crewName, jobs: 0, hires: new Set<number>(), pay: 0, charged: 0 };
    x.jobs++; x.hires.add(b.hireId); x.pay += payOf(b); x.charged += jobCharge(b) ?? 0; people.set(b.crewId, x);
  }
  const crew = [...people.values()].map(x => ({ crewId: x.crewId, name: x.name, jobs: x.jobs, hires: x.hires.size, pay: r2(x.pay), charged: r2(x.charged), margin: r2(x.charged - x.pay), marginPct: pct(x.charged - x.pay, x.charged) }))
    .sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name));

  return {
    from: new Date(dayOf(from)).toISOString().slice(0, 10), to: new Date(dayOf(to)).toISOString().slice(0, 10), periodDays,
    summary: { hires: counted.length, net: revenueNet, cost, margin: r2(revenueNet - cost), marginPct: pct(revenueNet - cost, revenueNet), pipeline: r2(quotes.reduce((a, p) => a + p.net, 0)), quotes: quotes.length,
      use: pct(kit.reduce((a, k) => a + k.unitDays, 0), kit.reduce((a, k) => a + k.owned, 0) * periodDays), idle: kit.filter(k => k.idle).length },
    byMonth, byClient, byCategory, hires, kit, crew,
    crewTotals: { jobs: crew.reduce((a, c) => a + c.jobs, 0), pay: r2(crew.reduce((a, c) => a + c.pay, 0)), charged: r2(crew.reduce((a, c) => a + c.charged, 0)) },
  };
}
export type RentalReport = ReturnType<typeof rentalReports>;
