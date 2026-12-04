// Add a library answer, case study or CV (directors and BD). Returns the whole library.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { answerFields, caseFields, cvFields, library, libraryViewer } from "@/lib/tenderLibrary";

export async function POST(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  const kind = (await params).kind;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Send the details" }, { status: 400 });
  let id: number;
  if (kind === "answers") {
    const f = await answerFields(b, true);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    // Whoever writes it owns it unless they pick someone
    id = (await prisma.libraryAnswer.create({ data: { ...f.data, ownerId: (f.data.ownerId as number | null) ?? v.userId, title: f.data.title as string, topic: f.data.topic as string } })).id;
  } else if (kind === "cases") {
    const f = await caseFields(b, true);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    id = (await prisma.caseStudy.create({ data: { ...f.data, title: f.data.title as string } })).id;
  } else if (kind === "cvs") {
    const f = await cvFields(b, true);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    id = (await prisma.bidCv.create({ data: { ...f.data, name: f.data.name as string } })).id;
  } else return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ id, library: await library() }, { status: 201 });
}
