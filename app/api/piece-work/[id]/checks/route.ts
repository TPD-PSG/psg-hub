// Add an item to a piece's checklist (anyone working on the build).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerForWork, piecesView } from "@/lib/pieceServer";
import { stageOfDepartment } from "@/lib/pieceWork";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await workerForWork(Number((await params).id));
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const text = typeof b.text === "string" ? b.text.trim().replace(/\s+/g, " ").slice(0, 200) : "";
  if (!text) return NextResponse.json({ error: "Say what needs checking" }, { status: 400 });
  if (o.work.status === "done") return NextResponse.json({ error: "It's complete: reopen it first" }, { status: 409 });
  await prisma.pieceCheck.create({ data: { workId: o.work.id, text, sortOrder: o.work.checks.length + 100 } });
  return NextResponse.json(await piecesView(o.w, stageOfDepartment(o.work.department)!), { status: 201 });
}
