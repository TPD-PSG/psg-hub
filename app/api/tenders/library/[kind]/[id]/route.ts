// Change a library answer, case study or CV (directors and BD). Archiving keeps it out of the
// library without losing it. Returns the whole library.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { answerFields, caseFields, cvFields, library, libraryViewer } from "@/lib/tenderLibrary";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  const { kind, id: raw } = await params;
  const id = Number(raw);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Send the changes" }, { status: 400 });
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (kind === "answers") {
    if (!(await prisma.libraryAnswer.count({ where: { id } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const f = await answerFields(b, false);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    await prisma.libraryAnswer.update({ where: { id }, data: f.data });
  } else if (kind === "cases") {
    if (!(await prisma.caseStudy.count({ where: { id } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const f = await caseFields(b, false);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    await prisma.caseStudy.update({ where: { id }, data: f.data });
  } else if (kind === "cvs") {
    if (!(await prisma.bidCv.count({ where: { id } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const f = await cvFields(b, false);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    await prisma.bidCv.update({ where: { id }, data: f.data });
  } else return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await library());
}
