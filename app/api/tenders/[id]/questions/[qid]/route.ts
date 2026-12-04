// One question on a bid. GET: its version history. PATCH: its details and our answer (anyone on the
// bid; a changed Ready answer goes back to Drafted). DELETE: directors, BD and the bid lead.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidData, bidFor, questionFields, questionFor, saveAnswer } from "@/lib/bid";

type P = { params: Promise<{ id: string; qid: string }> };

export async function GET(_: NextRequest, { params }: P) {
  const { id, qid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await questionFor(b, qid);
  if ("error" in x) return x.error;
  const versions = await prisma.bidAnswerVersion.findMany({ where: { questionId: x.q.id }, orderBy: { id: "desc" }, take: 50, select: { id: true, text: true, note: true, createdAt: true, savedBy: { select: { id: true, name: true } } } });
  return NextResponse.json({ versions });
}

export async function PATCH(req: NextRequest, { params }: P) {
  const { id, qid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await questionFor(b, qid);
  if ("error" in x) return x.error;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the changes" }, { status: 400 });
  const f = await questionFields(body, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  // Changing the question itself takes back an approval: the answer was approved against the old one
  const reworded = "wording" in f.data && f.data.wording !== x.q.wording && x.q.status === "ready";
  if (Object.keys(f.data).length) await prisma.bidQuestion.update({ where: { id: x.q.id }, data: { ...f.data, ...(reworded ? { status: "drafted", approvedById: null, approvedAt: null } : {}) } });
  if (typeof body.answer === "string") {
    const fresh = await prisma.bidQuestion.findUniqueOrThrow({ where: { id: x.q.id } });
    const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter(Number.isInteger) : []);
    await saveAnswer(fresh, body.answer.slice(0, 60000), body.source === "library" ? "library" : "edit", b.v.userId, { library: nums(body.libraryIds), cases: nums(body.caseIds) });
  }
  return NextResponse.json(await bidData(b));
}

export async function DELETE(_: NextRequest, { params }: P) {
  const { id, qid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  if (!b.canApprove) return NextResponse.json({ error: "Directors, BD and the bid lead delete questions" }, { status: 403 });
  const x = await questionFor(b, qid);
  if ("error" in x) return x.error;
  await prisma.bidQuestion.delete({ where: { id: x.q.id } });
  return NextResponse.json(await bidData(b));
}
