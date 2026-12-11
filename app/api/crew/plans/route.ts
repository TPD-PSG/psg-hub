// Replacing TeamTrack, stage 2a: crew bookings. GET the list and templates; POST a new one, blank or
// started from a template, a past booking, a signed-off staffing coster or a confirmed hire's crew lines.
// The proxy lets only the Crew area write here (Productions can look).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { myCompanyLimit, scopedEntityId } from "@/lib/companyScope";
import { blankPlan, onDates, readPlan, type PlanContent } from "@/lib/crewPlanCore";
import { listPlans, loadPlan, planInScope, quoteStart } from "@/lib/crewPlans";
import { numberUnlinkedPlan } from "@/lib/crewNumbers";

export const dynamic = "force-dynamic";
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));

export async function GET() {
  const u = await crewUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ ...(await listPlans()), canEdit: u.canEdit });
}

export async function POST(req: NextRequest) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const from = typeof b.from === "string" ? b.from : "blank";
  const start = isDay(b.start) ? b.start : null;
  const sourceId = Number(b.sourceId);
  let content: PlanContent, name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 120) : "";
  let quoted: number | null = null, startedFrom: string | null = null;
  const link: { productionId?: number | null; hireId?: number | null; jobId?: number | null; venueId?: number | null; venueText?: string | null; entityId?: number | null } = {};

  if (from === "template" || from === "copy") {
    const src = Number.isInteger(sourceId) ? await loadPlan(sourceId) : null;
    if (!src || src.isTemplate !== (from === "template") || !(await planInScope(src))) return NextResponse.json({ error: from === "template" ? "Pick a template" : "Pick a past booking" }, { status: 400 });
    if (!start) return NextResponse.json({ error: "Give the first day" }, { status: 400 });
    content = onDates(readPlan(src.content), start);
    name ||= from === "copy" ? `${src.name} (copy)` : src.name;
    startedFrom = from === "template" ? `template "${src.name}"` : `a copy of "${src.name}"`;
    if (from === "copy") Object.assign(link, { productionId: src.productionId, hireId: src.hireId, jobId: src.jobId, venueId: src.venueId, venueText: src.venueText, entityId: src.entityId });
  } else if (from === "coster" || from === "hire") {
    if (!Number.isInteger(sourceId)) return NextResponse.json({ error: "Pick where to start from" }, { status: 400 });
    const q = await quoteStart(from, sourceId);
    if ("error" in q) return NextResponse.json({ error: q.error }, { status: 400 });
    content = q.content; quoted = q.quoted; name ||= q.name;
    startedFrom = from === "coster" ? "the signed-off staffing coster" : "the confirmed quote's crew lines";
    Object.assign(link, { productionId: q.productionId ?? null, hireId: q.hireId ?? null, venueId: q.venueId, venueText: q.venueText ?? null, entityId: q.entityId });
  } else {
    content = blankPlan(start);
  }
  if (!name) return NextResponse.json({ error: "Give the booking a name" }, { status: 400 });
  const scoped = scopedEntityId(await myCompanyLimit(), link.entityId ?? (Number.isInteger(Number(b.entityId)) && b.entityId != null ? Number(b.entityId) : null));
  if ("error" in scoped) return NextResponse.json({ error: scoped.error }, { status: 400 });
  const made = await prisma.crewPlan.create({
    data: {
      name, content: JSON.stringify(content), quoted, startedFrom, status: "quote",
      productionId: link.productionId ?? null, hireId: link.hireId ?? null, jobId: link.jobId ?? null, venueId: link.venueId ?? null, venueText: link.venueText ?? null, entityId: scoped.entityId,
      pmId: u.userId || null, createdById: u.userId || null, updatedById: u.userId || null,
    },
  });
  await numberUnlinkedPlan(made.id); // no show, hire or build: its own CR- number (8 Dec 2026)
  return NextResponse.json({ id: made.id }, { status: 201 });
}

