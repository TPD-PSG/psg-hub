// A staffing coster's rows in crewing (crew booking parts 2 and 4, 5 Dec 2026), for PSG staff only:
// each bookable row, its run of days, what the producer is charged for it, what PSG pays (the booked
// pay, else the standard pay for the position), the margin, whether it's been moved across, and how
// it has changed since. Rows moved across that have since come off the coster are listed too.
// Never sent to producers, clients or crew.
import { prisma } from "@/lib/prisma";
import { parseContent } from "@/lib/staffingCosterServer";
import { bookableRows, rowChange, runSpan, runTotal, parseRun, CHANGE, type Change } from "@/lib/crewRun";
import { payRateFor } from "@/lib/crewBooking";
import { payAsDayRate } from "@/lib/crewPayRules";

const r2 = (n: number) => Math.round(n * 100) / 100;

export type Moved =
  | { kind: "job"; jobId: number; payRate: number | null; booked: string[]; asked: number; available: number; people: number[]; runDays: string | null }
  | { kind: "crew"; pcId: number; bookedVia: string; viaCompany: string | null; name: string; people: number[]; runDays: string | null };

export async function crewingState(costerId: number, productionId: number, content: ReturnType<typeof parseContent>) {
  const bookable = bookableRows(content);
  const [jobs, bookings, rates] = await Promise.all([
    prisma.crewJob.findMany({ where: { costerId }, select: { id: true, role: true, costerRowId: true, payRate: true, runDays: true, offers: { select: { crewId: true, status: true, crew: { select: { name: true } } } } } }),
    prisma.productionCrew.findMany({ where: { costerId, crewOffer: { is: null } }, select: { id: true, role: true, crewId: true, costerRowId: true, bookedVia: true, viaCompany: true, runDays: true, crew: { select: { name: true } } } }),
    prisma.crewPayRate.findMany({ select: { position: true, workerType: true, dayRate: true, hourRate: true, minHours: true, chargeHours: true } }),
  ]);
  const dayRates = rates.flatMap(r => { const d = payAsDayRate(r); return d == null ? [] : [{ position: r.position, dayRate: d }]; });
  const ids = [...new Set(bookable.map(r => r.row.crewId).filter((x): x is number => !!x))];
  const crew = new Map((ids.length ? await prisma.crew.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, phone: true } }) : []).map(c => [c.id, c]));
  const movedFor = (rowId: string): Moved | null => {
    const job = jobs.find(j => j.costerRowId === rowId);
    if (job) return { kind: "job", jobId: job.id, payRate: job.payRate, booked: job.offers.filter(o => o.status === "booked").map(o => o.crew.name), asked: job.offers.length, available: job.offers.filter(o => o.status === "available").length, people: job.offers.map(o => o.crewId), runDays: job.runDays };
    const pc = bookings.find(b => b.costerRowId === rowId);
    return pc ? { kind: "crew", pcId: pc.id, bookedVia: pc.bookedVia, viaCompany: pc.viaCompany, name: pc.crew.name, people: [pc.crewId], runDays: pc.runDays } : null;
  };

  const rows = bookable.map(({ row, department, run }) => {
    const moved = movedFor(row.id);
    const person = row.crewId ? crew.get(row.crewId) : null;
    const days = runTotal(run);
    const charge = row.rate == null ? null : r2(row.rate * days);
    // Crew are paid by the hour (7 Dec 2026): their day guide is the hourly rate × the usual hours
    const standardPay = payRateFor(row.position, dayRates);
    // What PSG pays: the job's day rate once moved via PSG; nothing for a company or direct booking; else the standard rate, as a guide
    const payRate = moved?.kind === "job" ? moved.payRate : moved?.kind === "crew" ? null : standardPay;
    const pay = payRate == null ? null : r2(payRate * days);
    const change: Change | null = moved ? rowChange({ crewId: row.crewId, run }, moved) : null;
    return {
      rowId: row.id, department, position: row.position, crewId: row.crewId, name: person?.name ?? row.name, onCrewList: !!person, hasContact: !!(person?.email || person?.phone),
      run, days, span: runSpan(run), standardPay, rate: row.rate, charge, payRate, pay, margin: charge != null && pay != null ? r2(charge - pay) : null,
      payFrom: moved?.kind === "job" ? "booked" as const : moved?.kind === "crew" ? "none" as const : standardPay != null ? "standard" as const : null,
      moved, change, changeLabel: change ? CHANGE[change] : null, wasRun: moved ? parseRun(moved.runDays) : null,
    };
  });
  const live = new Set(rows.map(r => r.rowId));
  // Moved across, but the row's no longer on the coster to be booked
  const gone = [
    ...jobs.filter(j => j.costerRowId && !live.has(j.costerRowId)).map(j => ({ rowId: j.costerRowId!, position: j.role, name: j.offers.find(o => o.status === "booked")?.crew.name ?? null, moved: movedFor(j.costerRowId!)!, run: parseRun(j.runDays) ?? [] })),
    ...bookings.filter(b => b.costerRowId && !live.has(b.costerRowId) && !jobs.some(j => j.costerRowId === b.costerRowId)).map(b => ({ rowId: b.costerRowId!, position: b.role ?? "", name: b.crew.name, moved: movedFor(b.costerRowId!)!, run: parseRun(b.runDays) ?? [] })),
  ].map(g => ({ ...g, change: "removed" as const, changeLabel: CHANGE.removed }));

  const withPay = rows.filter(r => r.charge != null && r.pay != null);
  const totals = {
    charge: r2(rows.reduce((a, r) => a + (r.charge ?? 0), 0)),
    pay: r2(withPay.reduce((a, r) => a + r.pay!, 0)),
    chargeWithPay: r2(withPay.reduce((a, r) => a + r.charge!, 0)),
    margin: r2(withPay.reduce((a, r) => a + r.margin!, 0)),
    noPay: rows.filter(r => r.pay == null).length,
  };
  return { productionId, rows, gone, totals, changes: rows.filter(r => r.change).length + gone.length };
}
export type CrewingState = Awaited<ReturnType<typeof crewingState>>;
