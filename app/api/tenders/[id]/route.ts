// One tender: read it, change it, delete it. Anyone on the bid can edit its details and its
// go / no-go notes; the lead, the team, the result and deleting are for directors and BD.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { setMembers, tenderDetail, tenderFields, tenderFor, tenderViewer } from "@/lib/tenders";
import { recomputeLibraryScores } from "@/lib/tenderResults";
import { removeFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  const t = await tenderDetail(v, Number((await params).id));
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(t);
}

const FULL_ONLY = ["leadId", "memberIds", "outcome"];

export async function PATCH(req: Request, { params }: Ctx) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  const found = await tenderFor(v, (await params).id);
  if ("error" in found) return found.error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  if (!v.full && FULL_ONLY.some(k => k in b)) return NextResponse.json({ error: "Directors and BD change the lead, the team and the result" }, { status: 403 });
  const f = await tenderFields(b, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const data = f.data;
  // Round 4 audit: the bid team can move a tender between Bidding and Submitted; anything else (past
  // the go / no-go, into or out of Result) is for directors and BD
  const TEAM_STAGES = ["bidding", "submitted"];
  if (!v.full && data.stage && data.stage !== found.tender.stage && !(TEAM_STAGES.includes(String(data.stage)) && TEAM_STAGES.includes(found.tender.stage))) {
    return NextResponse.json({ error: "Directors and BD move tenders past the go / no-go and into or out of Result" }, { status: 403 });
  }
  // Moving into Result needs a result; moving out of it clears one
  if (data.stage === "result" && !("outcome" in data) && found.tender.stage !== "result") return NextResponse.json({ error: "Say how it ended: won, lost or withdrawn" }, { status: 400 });
  if (data.stage && data.stage !== "result" && found.tender.stage === "result") { data.outcome = null; data.resultAt = null; if (found.tender.decision === "nogo") { data.decision = null; data.decisionReason = null; data.decidedAt = null; data.decidedById = null; } }
  if (data.outcome && !data.stage) data.stage = "result";
  if ("memberIds" in b) {
    const err = await setMembers(found.tender.id, b.memberIds);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
  }
  if (Object.keys(data).length) await prisma.tender.update({ where: { id: found.tender.id }, data });
  return NextResponse.json(await tenderDetail(v, found.tender.id));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  if (!v.full) return NextResponse.json({ error: "Directors and BD delete tenders" }, { status: 403 });
  const found = await tenderFor(v, (await params).id);
  if ("error" in found) return found.error;
  const tenderId = found.tender.id;
  // Note the stored files first; the rows go with the tender
  const [docs, sections, versions] = await Promise.all([
    prisma.buyerDocument.findMany({ where: { tenderId }, select: { fileKey: true } }),
    prisma.proposalSection.findMany({ where: { tenderId }, select: { imageKey: true } }),
    prisma.proposalVersion.findMany({ where: { tenderId }, select: { fileKey: true } }),
  ]);
  await prisma.tender.delete({ where: { id: tenderId } });
  const keys = [...docs.map(d => d.fileKey), ...sections.map(x => x.imageKey), ...versions.map(x => x.fileKey)];
  await Promise.all(keys.filter(Boolean).map(k => removeFile(k).catch(() => {})));
  // Its answers' marks no longer count towards the library's average scores
  await recomputeLibraryScores();
  return NextResponse.json({ ok: true });
}
