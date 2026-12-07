// Replacing TeamTrack, stage 2a: save any booking as a template (its roles, day labels, times, notes and
// kit, without dates or links). POST { name }.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { asTemplate, readPlan } from "@/lib/crewPlanCore";
import { loadPlan, planInScope } from "@/lib/crewPlans";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await loadPlan(id) : null;
  if (!p || !(await planInScope(p))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { name?: unknown };
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 120) : null;
  if (!name) return NextResponse.json({ error: "Name the template, e.g. Tour get-in and get-out" }, { status: 400 });
  if (await prisma.crewPlan.findFirst({ where: { isTemplate: true, name }, select: { id: true } })) return NextResponse.json({ error: `There's already a template called ${name}` }, { status: 409 });
  const t = await prisma.crewPlan.create({
    data: { name, isTemplate: true, status: "quote", content: JSON.stringify(asTemplate(readPlan(p.content))), notes: p.notes, wear: p.wear, createdById: u.userId || null, updatedById: u.userId || null },
  });
  return NextResponse.json({ id: t.id }, { status: 201 });
}
