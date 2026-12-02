// Answer a problem or question on a piece (PSG staff, or the department's head), which closes it
// and tells whoever raised it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerForPart, piecesView, headUserIds, stageLink, notify } from "@/lib/pieceServer";
import { stageOfDepartment } from "@/lib/pieceWork";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const i = /^\d+$/.test(id) ? await prisma.pieceIssue.findUnique({ where: { id: Number(id) } }) : null;
  if (!i) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await workerForPart(i.partId);
  if ("error" in o) return o.error;
  if (!o.w.staff && !(await headUserIds(o.w.job.id, i.department)).includes(o.w.userId)) return NextResponse.json({ error: "The head of department or PSG staff answer these" }, { status: 403 });
  if (i.status !== "open") return NextResponse.json({ error: "It's already answered" }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const answer = typeof b.answer === "string" ? b.answer.trim().slice(0, 3000) : "";
  if (!answer) return NextResponse.json({ error: "Write the answer" }, { status: 400 });
  await prisma.pieceIssue.update({ where: { id: i.id }, data: { status: "answered", answer, answeredBy: o.w.name.slice(0, 120), answeredAt: new Date() } });
  const stage = stageOfDepartment(i.department)!;
  if (i.raisedById && i.raisedById !== o.w.userId) await notify([i.raisedById], { title: `Answered: your ${i.kind} on ${o.part.label}`, body: `${o.w.name}: ${answer}`.slice(0, 1000), link: stageLink(o.w, stage), kind: "piece_answered" });
  return NextResponse.json(await piecesView(o.w, stage));
}
