// A bid's proposal (stage 5): anyone who can see the tender. GET the outline with each section's
// words worked out; POST { start: true } for the starting outline, or { kind, title } to add a
// section at the end; PUT { order: [ids] } after dragging sections into a new order.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { proposalData, sectionFields, startOutline } from "@/lib/proposal";
import { isSectionKind, SECTION_KIND_LABEL } from "@/lib/proposalCore";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  return NextResponse.json(await proposalData(b));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  if (body.start === true) {
    if (!(await startOutline(b))) return NextResponse.json({ error: "This proposal already has sections" }, { status: 400 });
    return NextResponse.json(await proposalData(b), { status: 201 });
  }
  if (!isSectionKind(body.kind)) return NextResponse.json({ error: "Pick what kind of section to add" }, { status: 400 });
  if (body.kind === "cover" && (await prisma.proposalSection.count({ where: { tenderId: b.tender.id, kind: "cover" } }))) {
    return NextResponse.json({ error: "There's already a cover" }, { status: 400 });
  }
  const f = await sectionFields(b.tender.id, { title: SECTION_KIND_LABEL[body.kind], ...body });
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const last = await prisma.proposalSection.aggregate({ where: { tenderId: b.tender.id }, _max: { sortOrder: true } });
  // The cover always goes first
  const sortOrder = body.kind === "cover" ? -1 : (last._max.sortOrder ?? -1) + 1;
  const s = await prisma.proposalSection.create({ data: { tenderId: b.tender.id, kind: body.kind, sortOrder, title: String(f.data.title), ...f.data } });
  return NextResponse.json({ ...(await proposalData(b)), id: s.id }, { status: 201 });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  const order = Array.isArray(body.order) ? body.order.map(Number) : [];
  const mine = await prisma.proposalSection.findMany({ where: { tenderId: b.tender.id }, select: { id: true, kind: true } });
  if (order.length !== mine.length || !mine.every(s => order.includes(s.id))) return NextResponse.json({ error: "The outline changed. Reload and try again." }, { status: 409 });
  // The cover stays at the front whatever the order sent
  const cover = mine.filter(s => s.kind === "cover").map(s => s.id);
  const ids = [...cover, ...order.filter((id: number) => !cover.includes(id))];
  await prisma.$transaction(ids.map((id: number, i: number) => prisma.proposalSection.update({ where: { id }, data: { sortOrder: i } })));
  return NextResponse.json(await proposalData(b));
}
