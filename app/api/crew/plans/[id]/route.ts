// Replacing TeamTrack, stage 2a: one crew booking. GET it with its summary and checks; PUT its details
// and plan; DELETE it. The proxy lets only the Crew area change it (Productions can look).
import { feesFirstOf } from "@/lib/rentals";
import { cleanBriefing } from "@/lib/crewBriefingCore";
import { NextRequest, NextResponse } from "next/server";
import { numberUnlinkedPlan } from "@/lib/crewNumbers";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { myCompanyLimit, inScope } from "@/lib/companyScope";
import { cleanPlan, isPlanStatus, readPlan } from "@/lib/crewPlanCore";
import { FILLS } from "@/lib/crewPickCore";
import { readDayIds } from "@/lib/crewAvailCore";
import { loadPlan, planEntity, planInScope, planView, rateMap, roleRates } from "@/lib/crewPlans";
import { syncFreelancerPosQuietly } from "@/lib/freelancerPos";
import { overnightUplift, safeRules, standardBriefing } from "@/lib/crewPay";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function find(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const p = Number.isInteger(id) ? await loadPlan(id) : null;
  return p && (await planInScope(p)) ? p : null;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await find(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [uplift, safe, briefing] = await Promise.all([overnightUplift(), safeRules(), standardBriefing()]);
  const plan = planView(p, await roleRates(), uplift, safe);
  // Off the crew quote but people on it (11 Dec 2026): only while someone still is
  if (plan.quoteGaps.length) {
    const picks = await prisma.crewPlanPick.findMany({ where: { planId: p.id, status: { in: FILLS } }, select: { roleId: true, dayIds: true } });
    plan.quoteGaps = plan.quoteGaps.filter(g => picks.some(k => plan.content.roles.find(r => r.id === k.roleId)?.role === g.role && readDayIds(k.dayIds).some(d => plan.content.days.find(x => x.id === d)?.date === g.date)));
  }
  // Its crew job's client pays the fees before the job and hasn't yet (12 Dec 2026): warn, never block
  const feesUnpaid = p.hireId ? await feesUnpaidFor(p.hireId) : null;
  return NextResponse.json({ plan, rates: await rateMap(), uplift, safe, standardBriefing: briefing, canEdit: u.canEdit, feesUnpaid });
}

async function feesUnpaidFor(hireId: number): Promise<"unflagged" | "with_finance" | "invoiced" | null> {
  const h = await prisma.rentalHire.findUnique({ where: { id: hireId }, select: { kind: true, status: true, feesFirst: true, client: { select: { creditTerms: true } }, financeFlags: { where: { kind: "fees" }, select: { status: true, paidAt: true } } } });
  if (!h || !["confirmed", "out"].includes(h.status)) return null;
  const f = h.financeFlags[0];
  if (!f) return feesFirstOf(h) ? "unflagged" : null;
  return f.paidAt ? null : f.status === "done" ? "invoiced" : "with_finance";
}

const optId = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
const optText = (v: unknown, max: number) => (typeof v === "string" ? (v.trim() ? v.trim().slice(0, max) : null) : undefined);

export async function PUT(req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await find(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: Record<string, unknown> = { updatedById: u.userId || null };

  if ("name" in b) {
    const name = optText(b.name, 120);
    if (!name) return NextResponse.json({ error: p.isTemplate ? "Give the template a name" : "Give the booking a name" }, { status: 400 });
    data.name = name;
  }
  if ("status" in b) {
    if (!isPlanStatus(b.status)) return NextResponse.json({ error: "Pick a status: quote, pencil, confirmed or cancelled" }, { status: 400 });
    data.status = b.status;
  }
  for (const k of ["notes", "wear", "venueText"] as const) if (k in b) data[k] = optText(b[k], k === "venueText" ? 200 : 2000) ?? null;
  if ("briefing" in b) data.briefing = cleanBriefing(b.briefing) || null; // stage 5c: extras to the standard briefing
  if ("quoted" in b) {
    const q = b.quoted === "" || b.quoted == null ? null : Number(b.quoted);
    if (q !== null && (!Number.isFinite(q) || q < 0 || q > 10_000_000)) return NextResponse.json({ error: "The quoted crew total must be a number" }, { status: 400 });
    data.quoted = q === null ? null : Math.round(q * 100) / 100;
  }
  // Links: each must exist (and be in the person's companies, where it has one)
  const limit = await myCompanyLimit();
  const checks = {
    productionId: (id: number) => prisma.production.findUnique({ where: { id }, select: { entityId: true } }),
    hireId: (id: number) => prisma.rentalHire.findUnique({ where: { id }, select: { entityId: true } }),
    jobId: (id: number) => prisma.job.findUnique({ where: { id }, select: { entityId: true } }),
    venueId: (id: number) => prisma.venue.findUnique({ where: { id }, select: { id: true } }).then(v => v && { entityId: null }),
    entityId: (id: number) => prisma.entity.findUnique({ where: { id }, select: { id: true } }).then(e => e && { entityId: id }),
    pmId: (id: number) => prisma.user.findFirst({ where: { id, role: { in: ["admin", "member"] } }, select: { id: true } }).then(x => x && { entityId: null }),
  } as const;
  for (const k of Object.keys(checks) as (keyof typeof checks)[]) {
    if (!(k in b)) continue;
    const id = optId(b[k]);
    if (id === undefined) return NextResponse.json({ error: `That ${k.replace("Id", "")} isn't valid` }, { status: 400 });
    if (id !== null) {
      const row = await checks[k](id);
      if (!row || (k !== "venueId" && k !== "pmId" && !inScope(limit, row.entityId))) return NextResponse.json({ error: `That ${k === "pmId" ? "PM" : k.replace("Id", "")} isn't one you can pick` }, { status: 400 });
    }
    data[k] = id;
  }
  if ("content" in b) {
    const c = cleanPlan(b.content, { template: p.isTemplate });
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    // Skill ratings part B: a role's skill must be on the skills list (an archived one only if it was already there)
    const want = [...new Set(c.data.roles.map(r => r.skillId).filter((x): x is number => !!x))];
    if (want.length) {
      const found = new Map((await prisma.skill.findMany({ where: { id: { in: want } }, select: { id: true, archived: true } })).map(x => [x.id, x.archived]));
      const before = new Set(readPlan(p.content).roles.map(r => r.skillId).filter(Boolean));
      if (want.some(id => !found.has(id) || (found.get(id) && !before.has(id)))) return NextResponse.json({ error: "A role's skill isn't on the skills list" }, { status: 400 });
    }
    // People picked for a role keep it on the plan: let them go first (stage 2b)
    if (!p.isTemplate) {
      const held = await prisma.crewPlanPick.findMany({ where: { planId: p.id, status: { in: FILLS } }, select: { roleId: true } });
      const gone = [...new Set(held.map(h => h.roleId))].filter(id => !c.data.roles.some(r => r.id === id));
      if (gone.length) {
        const names = readPlan(p.content).roles.filter(r => gone.includes(r.id)).map(r => r.role);
        return NextResponse.json({ error: `People are picked for ${names.join(", ") || "a role you took off"}: release or remove them first` }, { status: 409 });
      }
    }
    data.content = JSON.stringify(c.data);
  }
  await prisma.crewPlan.update({ where: { id: p.id }, data });
  if (!p.isTemplate) await numberUnlinkedPlan(p.id); // links taken off (or an older booking): its own CR- number
  if (!p.isTemplate) await syncFreelancerPosQuietly(p.id); // days, times or the paying company may have changed
  const saved = (await loadPlan(p.id))!;
  if (!inScope(limit, planEntity(saved)) && !saved.isTemplate) return NextResponse.json({ error: "Saved, but it now belongs to a company you can't see" }, { status: 200 });
  return NextResponse.json({ plan: planView(saved, await roleRates(), await overnightUplift(), await safeRules()) });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await find(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.crewPlan.delete({ where: { id: p.id } });
  return NextResponse.json({ ok: true });
}
