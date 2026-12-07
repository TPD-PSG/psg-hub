// Replacing TeamTrack, stage 5b part 2 (7 Dec 2026): safe-working warnings for one person across all
// their bookings, and the log of picking them anyway. The rules themselves are in safeWorkingCore.
import { prisma } from "@/lib/prisma";
import { cellKey, type PlanContent } from "@/lib/crewPlanCore";
import { readPlan } from "@/lib/crewPlanCore";
import { BUSY, readIds } from "@/lib/crewPickCore";
import { safeRules } from "@/lib/crewPay";
import { safeWarnings, WTD_WEEKS, type Shift } from "@/lib/safeWorkingCore";

const DAY = 86_400_000;
const shiftDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** The shifts of one pick: booked times, or the worked times where they're in. */
export function pickShifts(content: PlanContent, roleId: string, dayIds: string[], label: string, worked: Map<string, Shift> = new Map()): Shift[] {
  const out: Shift[] = [];
  for (const d of content.days) {
    if (!dayIds.includes(d.id) || !d.date) continue;
    const w = worked.get(d.date);
    if (w) { out.push({ ...w, label }); continue; }
    const c = content.cells[cellKey(roleId, d.id)];
    out.push({ date: d.date, call: c?.call ?? null, end: c?.end ?? null, split: c?.split ?? null, label });
  }
  return out;
}

/** Everything else this person is on (busy picks on live bookings), from 17 weeks before to a day after. */
async function otherShifts(who: { crewId?: number; userId?: number }, planId: number, from: string, to: string): Promise<Shift[]> {
  const picks = await prisma.crewPlanPick.findMany({
    where: { ...who, status: { in: BUSY }, planId: { not: planId }, plan: { isTemplate: false, status: { not: "cancelled" } } },
    select: { roleId: true, dayIds: true, plan: { select: { name: true, content: true } }, times: { select: { date: true, call: true, end: true, splitCall: true, splitEnd: true } } },
  });
  const out: Shift[] = [];
  for (const k of picks) {
    const worked = new Map(k.times.map(t => [t.date, { date: t.date, call: t.call, end: t.end, split: t.splitCall ? { call: t.splitCall, end: t.splitEnd } : null, label: "" } as Shift]));
    for (const s of pickShifts(readPlan(k.plan.content), k.roleId, readIds(k.dayIds), k.plan.name, worked)) if (s.date >= from && s.date <= to) out.push(s);
  }
  return out;
}

/** Warnings for picking someone onto these days of a role: long days, short rest, the 48-hour average. */
export async function safetyWarnings(who: { crewId?: number; userId?: number }, crew: boolean, content: PlanContent, roleId: string, dayIds: string[], planId: number) {
  const added = pickShifts(content, roleId, dayIds, "");
  if (!added.length) return [];
  const dates = added.map(s => s.date).sort();
  const others = await otherShifts(who, planId, shiftDay(dates[0], -WTD_WEEKS * 7), shiftDay(dates[dates.length - 1], 1));
  return safeWarnings(added, others, await safeRules(), crew);
}

/** Picked anyway: who, the warnings, why, by whom. */
export async function logOverride(planId: number, who: { crewId?: number; userId?: number }, role: string, warnings: string[], reason: string, byId: number | null) {
  const name = who.crewId ? (await prisma.crew.findUnique({ where: { id: who.crewId }, select: { name: true } }))?.name
    : who.userId ? (await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true, email: true } }).then(x => x?.name || x?.email)) : null;
  await prisma.crewSafetyOverride.create({ data: { planId, crewId: who.crewId ?? null, userId: who.userId ?? null, name: name ?? "Someone", role, warnings: JSON.stringify(warnings), reason: reason || null, byId } });
}

/** The booking's overrides, newest first, for the People panel. */
export async function overridesFor(planId: number) {
  const rows = await prisma.crewSafetyOverride.findMany({ where: { planId }, orderBy: { id: "desc" }, take: 100, include: { by: { select: { name: true } } } });
  return rows.map(o => {
    let warnings: string[] = [];
    try { const w = JSON.parse(o.warnings); if (Array.isArray(w)) warnings = w.filter(x => typeof x === "string"); } catch { /* old row */ }
    return { id: o.id, name: o.name, role: o.role, warnings, reason: o.reason, by: o.by?.name ?? null, at: o.createdAt.toISOString() };
  });
}
