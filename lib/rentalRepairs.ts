// Repairs and inspections on rental kit (3 Dec 2026). Inspections are set on the product (PAT every
// 12 months…) and each unit keeps its own results. A failed one opens a repair and the unit can't go
// out until a pass; an overdue one can go out, with a warning. Checked in damaged opens a repair too.
import { prisma } from "@/lib/prisma";

import { CHECK_KINDS, REPAIR_SOURCE, checkName, addMonths, stateOf, today, type CheckState } from "@/lib/rentalChecks";
export { CHECK_KINDS, REPAIR_SOURCE, checkName, addMonths, stateOf, type CheckState };

/** Each unit's inspections: the checks its product needs, with the latest result of each. */
export async function checkStates(unitIds: number[]): Promise<Map<number, CheckState[]>> {
  const out = new Map<number, CheckState[]>();
  if (!unitIds.length) return out;
  const units = await prisma.rentalUnit.findMany({ where: { id: { in: unitIds } }, select: { id: true, product: { select: { checks: { orderBy: { sortOrder: "asc" } } } } } });
  const checkIds = units.flatMap(u => u.product.checks.map(c => c.id));
  const recs = checkIds.length ? await prisma.rentalCheckRecord.findMany({ where: { unitId: { in: unitIds }, checkId: { in: checkIds } }, orderBy: [{ doneAt: "desc" }, { id: "desc" }], select: { unitId: true, checkId: true, doneAt: true, passed: true, nextDue: true, doneBy: true } }) : [];
  const latest = new Map<string, (typeof recs)[number]>();
  for (const r of recs) if (!latest.has(`${r.unitId}|${r.checkId}`)) latest.set(`${r.unitId}|${r.checkId}`, r);
  const now = today();
  for (const u of units) out.set(u.id, u.product.checks.map(c => {
    const l = latest.get(`${u.id}|${c.id}`) ?? null;
    return { checkId: c.id, name: checkName(c), kind: c.kind, intervalMonths: c.intervalMonths, lastDone: l?.doneAt ?? null, passed: l?.passed ?? null, nextDue: l?.nextDue ?? null, doneBy: l?.doneBy ?? null, state: stateOf(l, now) };
  }));
  return out;
}

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Before units go out: a failed check blocks (says which), an overdue or never-done one warns. */
export async function checkGate(units: { id: number; barcode: string }[]): Promise<{ block: string | null; warn: string | null }> {
  const states = await checkStates(units.map(u => u.id));
  const warns: string[] = [];
  for (const u of units) {
    for (const s of states.get(u.id) ?? []) {
      if (s.state === "failed") return { block: `${u.barcode} failed its ${s.name}${s.lastDone ? ` on ${fmt(s.lastDone)}` : ""}. Record a pass before it goes out.`, warn: null };
      if (s.state === "overdue") warns.push(`${u.barcode}: ${s.name} overdue (was due ${fmt(s.nextDue!)})`);
      // Never done: silent on scan-out (3 Dec 2026, Toby); it still shows on Inspections and Kit
    }
  }
  return { block: null, warn: warns.length ? warns.slice(0, 3).join("; ") + (warns.length > 3 ? ` and ${warns.length - 3} more` : "") : null };
}

/** Open a repair on a unit and take it out of service (a lost or retired unit stays as it is). */
export async function openRepair(d: { entityId: number; unitId: number; hireId?: number | null; source: keyof typeof REPAIR_SOURCE; fault: string; userId: number | null; chargedAmount?: number | null }) {
  const r = await prisma.rentalRepair.create({ data: { entityId: d.entityId, unitId: d.unitId, hireId: d.hireId ?? null, source: d.source, fault: d.fault.slice(0, 1000), openedById: d.userId, chargedAmount: d.chargedAmount ?? null } });
  await prisma.rentalUnit.updateMany({ where: { id: d.unitId, status: "available" }, data: { status: "repair" } });
  return r;
}

/** After a repair closes: back in service if nothing else is open on it (written off = retired). */
export async function afterRepairClosed(unitId: number, writtenOff: boolean) {
  if (writtenOff) { await prisma.rentalUnit.update({ where: { id: unitId }, data: { status: "retired" } }); return; }
  const still = await prisma.rentalRepair.count({ where: { unitId, status: "open" } });
  if (!still) await prisma.rentalUnit.updateMany({ where: { id: unitId, status: "repair" }, data: { status: "available" } });
}

/** Record an inspection result on a unit. A fail opens a repair (one per failed check). */
export async function recordCheck(d: { unit: { id: number; barcode: string; productName: string; entityId: number }; check: { id: number; kind: string; label: string | null; intervalMonths: number }; doneAt: Date; passed: boolean; doneBy: string; notes: string | null; userId: number }) {
  const nextDue = d.check.intervalMonths > 0 ? addMonths(d.doneAt, d.check.intervalMonths) : null;
  let repairId: number | null = null;
  if (!d.passed) {
    const r = await openRepair({ entityId: d.unit.entityId, unitId: d.unit.id, source: "inspection", fault: `Failed ${checkName(d.check)}${d.notes ? `: ${d.notes}` : ""}`, userId: d.userId });
    repairId = r.id;
  }
  return prisma.rentalCheckRecord.create({ data: { checkId: d.check.id, unitId: d.unit.id, doneAt: d.doneAt, passed: d.passed, doneBy: d.doneBy, notes: d.notes, nextDue, repairId, recordedById: d.userId } });
}

export const REPAIR_INCLUDE = {
  unit: { select: { id: true, barcode: true, serial: true, status: true, product: { select: { id: true, name: true, category: true, replacementCost: true } } } },
  hire: { select: { id: true, number: true, title: true, status: true, clientName: true } },
  supplier: { select: { id: true, name: true } },
  openedBy: { select: { name: true } },
  closedBy: { select: { name: true } },
  photos: { orderBy: { id: "asc" as const }, select: { id: true, caption: true, createdAt: true, takenBy: { select: { name: true } } } }, // damage photos (3 Dec 2026)
  financeFlag: { select: { id: true, kind: true, status: true, netAmount: true, vatAmount: true, reference: true, flaggedAt: true, doneAt: true, flaggedBy: { select: { name: true } }, doneBy: { select: { name: true } } } },
} as const;
