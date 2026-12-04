// One proposal section: change it (heading, text, which question, case studies or CVs it pulls),
// or take it out of the proposal (anyone on the bid; the page confirms first). Taking a section out
// never touches the answer, case study or CV it pulled from.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { clearSectionImage, proposalData, sectionFields, sectionFor } from "@/lib/proposal";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await sectionFor(b, sid);
  if ("error" in x) return x.error;
  const f = await sectionFields(b.tender.id, await req.json().catch(() => ({})));
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (Object.keys(f.data).length) await prisma.proposalSection.update({ where: { id: x.s.id }, data: f.data });
  return NextResponse.json(await proposalData(b));
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await sectionFor(b, sid);
  if ("error" in x) return x.error;
  if (x.s.imageMime) await clearSectionImage(x.s);
  await prisma.proposalSection.delete({ where: { id: x.s.id } });
  return NextResponse.json(await proposalData(b));
}
