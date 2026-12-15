// Replacing TeamTrack, stage 4b part 4 (7 Dec 2026): freelancer POs, the sums. One PO per freelancer
// per job: a line for each day they're confirmed on, at their day rate for the role and the booked
// times (Toby, 7 Dec 2026: a half day at 6 hours or less, a day up to 12, a day and a half over 12). Days
// with no rate go on at £0 and are listed, so the office can set one. When their invoice comes in, it
// is checked against the PO. No database here.
import { addDays, cellKey, shiftHours, type PlanContent } from "./crewPlanCore.ts";
import { freelancePay, FREELANCE_KIND, type DayRate } from "./crewPayRules.ts";

export type PoPick = { roleId: string; dayIds: string[] };
export type PoLine = { description: string; quantity: number; unit: string | null; unitCost: number; stockItemId: null; sortOrder: number };

const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Pay for a number of days as quoted (11 Dec 2026, Toby: use the quote's "× days"): 0.5 is the half-day
 *  rate, 1 the day rate, 1.5 a day and a half day; whole days at the day rate plus a half day for any half. */
export function quotedDaysPay(units: number, rate: DayRate) {
  const whole = Math.floor(units + 1e-9), half = units - whole >= 0.5 - 1e-9;
  return r2(whole * rate.dayRate + (half ? rate.halfDayRate : 0));
}
/** The days charged for each role on each date of a quote's crew lines, as the quote shows them (15 Dec
 *  2026, Toby: a 14-hour day quoted as a day was paid as a day and a half). Every day of a line counts,
 *  not just its first; no "× days" set is 1; a line ending in a half (2.5 days) has a half last. */
export function quotedDayUnits(lines: { crewRole: string | null; first: string; crewDays: number | null; crewDayUnits: number | null }[]) {
  const out = new Map<string, number>();
  for (const c of lines) {
    if (!c.crewRole) continue;
    const units = c.crewDayUnits ?? 1;
    for (let i = 0, left = c.crewDays ?? 1; left > 0; i++, left -= 1) {
      const k = `${c.crewRole.trim().toLowerCase()}|${addDays(c.first, i)}`;
      if (!out.has(k)) out.set(k, (left >= 1 ? 1 : 0.5) * units);
    }
  }
  return (role: string, date: string) => out.get(`${role.trim().toLowerCase()}|${date}`) ?? null;
}
const unitsWords = (u: number) => (u === 0.5 ? "half day" : u === 1 ? "day" : u === 1.5 ? "day and a half" : `${u} days`);

/** The PO's lines for one freelancer's places on a job (date order). `unitsOf` gives the "× days" on the
 *  quote for a role on a date (a crew job from a quote); where it does, that's what's paid, not the hours. */
export function freelancerPoLines(content: PlanContent, picks: PoPick[], rateOf: (role: string) => DayRate | null, unitsOf?: (role: string, date: string) => number | null) {
  const rows: { date: string; role: string; line: Omit<PoLine, "sortOrder"> }[] = [];
  const noRate: { date: string; role: string }[] = [];
  for (const k of picks) {
    const role = content.roles.find(r => r.id === k.roleId);
    if (!role) continue;
    const rate = rateOf(role.role);
    for (const d of content.days.filter(x => k.dayIds.includes(x.id) && x.date)) {
      const cell = content.cells[cellKey(k.roleId, d.id)];
      if (!cell || !cell.count) continue;
      const times = cell.call && cell.end ? ` · ${cell.call}–${cell.end}${cell.split ? `, ${cell.split.call}–${cell.split.end}` : ""}` : "";
      if (!rate) noRate.push({ date: d.date!, role: role.role });
      const units = unitsOf?.(role.role, d.date!) ?? null;
      const pay = !rate ? null : units != null && units > 0 ? { amount: quotedDaysPay(units, rate), words: `${unitsWords(units)} (as quoted)` } : (() => { const f = freelancePay(shiftHours(cell), rate); return { amount: f.amount, words: FREELANCE_KIND[f.kind] }; })();
      rows.push({ date: d.date!, role: role.role, line: { description: `${dayWords(d.date!)} · ${role.role}${times}${pay ? ` · ${pay.words}` : " (rate to be agreed)"}`, quantity: 1, unit: "day", unitCost: pay ? pay.amount : 0, stockItemId: null } });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.role.localeCompare(b.role));
  const lines: PoLine[] = rows.map((r, i) => ({ ...r.line, sortOrder: i }));
  return { lines, total: r2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0)), days: lines.length, noRate };
}

/** Do two sets of lines say the same (so the PO needn't change)? */
export const sameLines = (a: { description: string; quantity: number; unitCost: number }[], b: { description: string; quantity: number; unitCost: number }[]) =>
  a.length === b.length && a.every((l, i) => l.description === b[i].description && l.quantity === b[i].quantity && l.unitCost === b[i].unitCost);

/** A freelancer's invoice against their PO: what they've already invoiced on it counts too. */
export function checkAgainstPo(net: number, poTotal: number, alreadyInvoiced: number) {
  const left = r2(poTotal - alreadyInvoiced);
  const over = r2(net - left);
  return { left, over: over > 0.5 ? over : 0, ok: over <= 0.5 };
}

/** Read the invoice form a freelancer sends in the app. */
export function readFreelancerInvoice(b: { reference?: unknown; net?: unknown; vat?: unknown; issueDate?: unknown }) {
  const reference = String(b.reference ?? "").trim().slice(0, 60);
  const net = Number(String(b.net ?? "").replace(/[£,\s]/g, ""));
  const vat = b.vat === "" || b.vat == null ? 0 : Number(String(b.vat).replace(/[£,\s]/g, ""));
  const issueDate = String(b.issueDate ?? "");
  if (!reference) return { error: "Put your invoice number" };
  if (!Number.isFinite(net) || net <= 0 || net > 100_000) return { error: "Put the amount before VAT" };
  if (!Number.isFinite(vat) || vat < 0 || vat > net * 0.2 + 0.01) return { error: "The VAT can't be more than 20% of the amount" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || Number.isNaN(Date.parse(issueDate))) return { error: "Put the invoice date" };
  return { data: { reference, net: r2(net), vat: r2(vat), issueDate } };
}
