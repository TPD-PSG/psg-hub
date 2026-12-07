// Replacing TeamTrack, stage 4a: a freelancer's IR35 status, the date assessed and the factors.
// GET (PSG staff); PUT (admins, or staff who can edit production settings). Reviewed every 12 months.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanIr35 } from "@/lib/crewPayCardCore";
import { ir35View, NO_EDIT, ratesUser } from "@/lib/crewPayCard";

export const dynamic = "force-dynamic";

const IR35_SELECT = { workerType: true, ir35Status: true, ir35ReviewedAt: true, ir35Factors: true, ir35Notes: true, ir35By: { select: { name: true } } } as const;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ crewId: string }> }) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  const id = Number((await params).crewId);
  const c = Number.isInteger(id) ? await prisma.crew.findUnique({ where: { id }, select: IR35_SELECT }) : null;
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ir35: c.workerType === "freelancer" ? ir35View(c) : null, canEdit: u.canEdit });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ crewId: string }> }) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: NO_EDIT }, { status: 403 });
  const id = Number((await params).crewId);
  const c = Number.isInteger(id) ? await prisma.crew.findUnique({ where: { id }, select: { workerType: true } }) : null;
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (c.workerType !== "freelancer") return NextResponse.json({ error: "IR35 is for freelancers. Crew are paid by self-billing." }, { status: 400 });
  const r = cleanIr35(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const saved = await prisma.crew.update({
    where: { id },
    data: { ir35Status: r.data.status, ir35ReviewedAt: r.data.reviewedAt, ir35Factors: JSON.stringify(r.data.factors), ir35Notes: r.data.notes, ir35ById: u.userId || null },
    select: IR35_SELECT,
  });
  return NextResponse.json({ ir35: ir35View(saved) });
}
