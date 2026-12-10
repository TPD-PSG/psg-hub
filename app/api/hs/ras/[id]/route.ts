// Group H&S stage 3: one risk assessment. Staff read it; its company's editors write it while it's a
// draft (or To write). A current one is changed by starting a review (status route), not here.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readAffected, readHazards } from "@/lib/hsRa";
import { resetPackSignoff } from "@/lib/hsShow";
import { loadRa } from "../load";

export const dynamic = "force-dynamic";
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  return NextResponse.json(r.d);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  const { d } = r;
  if (!d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads change this assessment" }, { status: 403 });
  if (d.ra.status !== "draft" && d.ra.status !== "to_write") return NextResponse.json({ error: "It's in force: start a review to change it" }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const title = text(b.title, 160);
  if (!title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const hz = readHazards(b.hazards ?? []);
  if ("error" in hz) return NextResponse.json({ error: hz.error }, { status: 400 });
  let reviewDue: Date | null = null;
  if (b.reviewDue) { reviewDue = new Date(b.reviewDue); if (Number.isNaN(reviewDue.getTime())) return NextResponse.json({ error: "That review date isn't right" }, { status: 400 }); }
  await prisma.$transaction([
    prisma.hsHazard.deleteMany({ where: { assessmentId: d.ra.id } }),
    prisma.hsHazard.createMany({ data: hz.rows.map((h, i) => ({ ...h, assessmentId: d.ra.id, sortOrder: i + 1 })) }),
    prisma.hsRiskAssessment.update({ where: { id: d.ra.id }, data: {
      title, location: text(b.location, 160), description: text(b.description, 8000), ppe: text(b.ppe, 500), links: text(b.links, 500), affected: readAffected(b.affected), reviewDue,
      // Writing it turns To write into a draft; any change takes the assessor's signature off (they sign what's there)
      status: "draft", assessedById: null, assessedName: null, assessedPosition: null, assessedSignature: null, assessedAt: null,
    } }),
  ]);
  // Stage 7: a show RA changed, so the show's pack is written, reviewed and countersigned again
  if (d.ra.packId) await resetPackSignoff(d.ra.packId);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  if (!r.d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads remove assessments" }, { status: 403 });
  if (r.d.ra.status === "current") return NextResponse.json({ error: "It's in force: archive it instead" }, { status: 409 });
  await prisma.hsRiskAssessment.delete({ where: { id: r.d.ra.id } });
  if (r.d.ra.packId) await resetPackSignoff(r.d.ra.packId);
  return NextResponse.json({ ok: true });
}
