// Raise a problem or question about a piece's work, to the department's head or the build's PM
// (anyone working on the build). They're told; the work can't be marked complete while it's open.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerForPart, piecesView, headUserIds, pmUserIds, stageLink, notify } from "@/lib/pieceServer";
import { stageOfDepartment } from "@/lib/pieceWork";
import { departmentLabel } from "@/lib/staffing";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await workerForPart(Number((await params).id));
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const stage = stageOfDepartment(b.department);
  if (!stage) return NextResponse.json({ error: "Which department is it about?" }, { status: 400 });
  const kind = b.kind === "problem" ? "problem" : "question";
  const sendTo = b.sendTo === "pm" ? "pm" : "head";
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 3000) : "";
  if (!text) return NextResponse.json({ error: `Say what the ${kind} is` }, { status: 400 });
  await prisma.pieceIssue.create({ data: { partId: o.part.id, department: b.department, kind, sendTo, text, raisedById: o.w.userId } });
  const heads = sendTo === "head" ? await headUserIds(o.w.job.id, b.department) : [];
  const to = heads.length ? heads : await pmUserIds(o.w.job);
  await notify(to.filter(id => id !== o.w.userId), { title: `${kind === "problem" ? "Problem" : "Question"} on ${o.part.label} (${departmentLabel(b.department)})`, body: `${o.w.name}: ${text}`.slice(0, 1000), link: stageLink(o.w, stage), kind: "piece_problem" });
  return NextResponse.json(await piecesView(o.w, stage), { status: 201 });
}
