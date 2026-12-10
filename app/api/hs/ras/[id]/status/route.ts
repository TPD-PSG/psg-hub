// Group H&S stage 3: start a review of one in force (it goes back to draft: both signatures and the
// read list's signatures are cleared, as it must be signed and read again), archive one, or bring an
// archived one back as a draft.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadRa } from "../../load";

const CLEAR = { assessedById: null, assessedName: null, assessedPosition: null, assessedSignature: null, assessedAt: null, counterById: null, counterName: null, counterPosition: null, counterSignature: null, counterAt: null };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  const { d } = r;
  if (!d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads do this" }, { status: 403 });
  const { action } = await req.json().catch(() => ({}));
  const id = d.ra.id;
  if (action === "review") {
    if (d.ra.status !== "current") return NextResponse.json({ error: "Only one in force is reviewed" }, { status: 409 });
    await prisma.$transaction([
      prisma.hsRiskAssessment.update({ where: { id }, data: { status: "draft", ...CLEAR } }),
      prisma.hsRaReader.updateMany({ where: { assessmentId: id }, data: { signedAt: null, via: null } }),
    ]);
  } else if (action === "archive") {
    if (d.ra.status === "archived") return NextResponse.json({ error: "It's already archived" }, { status: 409 });
    await prisma.hsRiskAssessment.update({ where: { id }, data: { status: "archived" } });
  } else if (action === "restore") {
    if (d.ra.status !== "archived") return NextResponse.json({ error: "It isn't archived" }, { status: 409 });
    await prisma.hsRiskAssessment.update({ where: { id }, data: { status: "draft", ...CLEAR } });
  } else return NextResponse.json({ error: "Review, archive or restore?" }, { status: 400 });
  return NextResponse.json({ ok: true });
}
