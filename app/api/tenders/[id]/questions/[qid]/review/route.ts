// Review an answer (brief: "review is a simple approve or comment"):
// - send: anyone on the bid sends it to a reviewer (default the bid lead), who's told;
// - approve: directors, BD or the bid lead mark it Ready (the only way to Ready);
// - comment: the same people send it back with a note; whoever wrote it is told.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidData, bidFor, notifyBid, questionFor } from "@/lib/bid";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; qid: string }> }) {
  const { id, qid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await questionFor(b, qid);
  if ("error" in x) return x.error;
  const q = x.q;
  const body = await req.json().catch(() => ({}));
  const link = `/tenders/${b.tender.id}?section=questions&q=${q.id}`;
  const label = `Q${q.number}`;
  if (!q.answer.trim()) return NextResponse.json({ error: "Write an answer first" }, { status: 400 });
  // Whoever last saved the answer (else its owner) hears back
  const writer = (await prisma.bidAnswerVersion.findFirst({ where: { questionId: q.id, savedById: { not: null } }, orderBy: { id: "desc" }, select: { savedById: true } }))?.savedById ?? q.ownerId;

  if (body.action === "send") {
    const reviewerId = body.reviewerId ? Number(body.reviewerId) : b.tender.leadId;
    if (!reviewerId || !(await prisma.user.count({ where: { id: reviewerId, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return NextResponse.json({ error: "Pick who reviews it" }, { status: 400 });
    if (q.status === "ready") return NextResponse.json({ error: "It's already approved" }, { status: 400 });
    await prisma.bidQuestion.update({ where: { id: q.id }, data: { status: "review", reviewerId, reviewNote: null } });
    await notifyBid([reviewerId], `${label} needs your review`, `${b.tender.title}: ${q.wording.slice(0, 120)}`, link, b.v.userId);
  } else if (body.action === "approve" || body.action === "comment") {
    if (!b.canApprove) return NextResponse.json({ error: "Directors, BD and the bid lead approve answers" }, { status: 403 });
    if (body.action === "approve") {
      await prisma.$transaction([
        prisma.bidQuestion.update({ where: { id: q.id }, data: { status: "ready", approvedById: b.v.userId, approvedAt: new Date(), reviewNote: null } }),
        prisma.bidAnswerVersion.create({ data: { questionId: q.id, text: q.answer, note: "Approved", savedById: b.v.userId } }),
      ]);
      await notifyBid([writer, q.ownerId], `${label} approved`, b.tender.title, link, b.v.userId);
    } else {
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : "";
      if (!note) return NextResponse.json({ error: "Say what needs changing" }, { status: 400 });
      await prisma.bidQuestion.update({ where: { id: q.id }, data: { status: "drafted", reviewNote: note, approvedById: null, approvedAt: null } });
      await notifyBid([writer, q.ownerId], `${label}: changes asked for`, note.slice(0, 160), link, b.v.userId);
    }
  } else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  return NextResponse.json(await bidData(b));
}
