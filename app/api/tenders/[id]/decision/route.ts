// Go / no-go (directors and BD). Go sets up the bid (it moves to Bidding); no-go needs a reason,
// kept for reporting, and files the tender under Result. { decision: null } undoes either.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tenderDetail, tenderFor, tenderViewer } from "@/lib/tenders";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  if (!v.full) return NextResponse.json({ error: "Directors and BD decide go or no-go" }, { status: 403 });
  const found = await tenderFor(v, (await params).id);
  if ("error" in found) return found.error;
  const b = await req.json().catch(() => ({}));
  const id = found.tender.id;
  if (b.decision === "go") {
    await prisma.tender.update({ where: { id }, data: { decision: "go", decisionReason: null, decidedById: v.userId, decidedAt: new Date(), outcome: null, resultAt: null, stage: ["watching", "deciding", "result"].includes(found.tender.stage) ? "bidding" : found.tender.stage } });
  } else if (b.decision === "nogo") {
    const reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 1000) : "";
    if (!reason) return NextResponse.json({ error: "Give a reason for the no-go" }, { status: 400 });
    await prisma.tender.update({ where: { id }, data: { decision: "nogo", decisionReason: reason, decidedById: v.userId, decidedAt: new Date(), stage: "result", outcome: "nogo", resultAt: new Date() } });
  } else if (b.decision === null) {
    await prisma.tender.update({ where: { id }, data: { decision: null, decisionReason: null, decidedById: null, decidedAt: null, ...(found.tender.decision === "nogo" ? { outcome: null, resultAt: null } : {}), stage: "deciding" } });
  } else {
    return NextResponse.json({ error: "Go or no-go?" }, { status: 400 });
  }
  return NextResponse.json(await tenderDetail(v, id));
}
