// A build's workshop details: its client, its project manager, stage (the old one-at-a-time move; see /stages for several at once), due-out date, collection or delivery, notes, and the show
// it's for, and closing the whole job once it's delivered (complete: true / false). Any PSG staff can change
// these (no money involved).
import { denyOutOfScope } from "@/lib/companyScope";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireJobViewer, loadJob } from "@/lib/jobData";
import { isBuildStage, normStage, type BuildStage } from "@/lib/buildStages";
import { moveBuildTo } from "@/lib/jobStages";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const outOfScope = await denyOutOfScope("job", (await params).id); // companies they can see
  if (outOfScope) return outOfScope;
  const v = await requireJobViewer();
  if ("error" in v) return v.error;
  const id = parseInt((await params).id);
  const job = await prisma.job.findUnique({ where: { id }, select: { stage: true, status: true, stageRows: { where: { stage: "delivery" }, select: { status: true } } } });
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const data: Record<string, unknown> = {};
  let moveStage: BuildStage | null | undefined;
  if (has("stage")) {
    if (body.stage !== null && !isBuildStage(body.stage)) return NextResponse.json({ error: "Unknown stage" }, { status: 400 });
    moveStage = body.stage === null ? null : normStage(body.stage);
  }
  const date = (v: unknown) => (typeof v === "string" && (toDate(v) ?? null));
  if (has("dueOut")) data.endDate = date(body.dueOut);
  if (has("startDate")) data.startDate = date(body.startDate);
  if (has("deliveryMethod")) {
    if (body.deliveryMethod !== null && body.deliveryMethod !== "" && !["collection", "delivery"].includes(body.deliveryMethod)) return NextResponse.json({ error: "Collection or delivery" }, { status: 400 });
    data.deliveryMethod = body.deliveryMethod || null;
  }
  if (has("deliveryNotes")) data.deliveryNotes = typeof body.deliveryNotes === "string" && body.deliveryNotes.trim() ? body.deliveryNotes.trim().slice(0, 1000) : null;
  if (has("pmUserId")) {
    const uid = body.pmUserId === "" || body.pmUserId == null ? null : Number(body.pmUserId);
    if (uid !== null && !(await prisma.user.count({ where: { id: uid, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return NextResponse.json({ error: "The project manager is one of PSG's staff" }, { status: 400 });
    data.pmUserId = uid;
  }
  // the build's client (16 Dec 2026, Toby: "we should be able to edit")
  if (has("clientId")) {
    const cid = body.clientId === "" || body.clientId == null ? null : Number(body.clientId);
    if (cid !== null && !(Number.isInteger(cid) && (await prisma.client.count({ where: { id: cid } })))) return NextResponse.json({ error: "Unknown client" }, { status: 400 });
    data.clientId = cid;
  }
  if (has("forProductionId")) {
    const pid = body.forProductionId === "" || body.forProductionId == null ? null : Number(body.forProductionId);
    if (pid !== null && !(await prisma.production.count({ where: { id: pid } }))) return NextResponse.json({ error: "Unknown production" }, { status: 400 });
    data.forProductionId = pid;
  }
  // The old single-stage move (board arrows, the Hub's build panel): stages before it complete, it
  // under way. From Build on it waits for drawings sign-off; an admin can override, with a reason.
  if (moveStage) {
    const r = await moveBuildTo(id, moveStage, { userId: v.userId, role: v.role }, body.override ? { reason: typeof body.overrideReason === "string" ? body.overrideReason : "" } : undefined);
    if ("error" in r) return NextResponse.json({ error: r.error, blockers: r.blockers, canOverride: r.canOverride }, { status: r.status });
  } else if (moveStage === null && job.stage) {
    await prisma.jobStage.deleteMany({ where: { jobId: id } });
    data.stage = null; data.stageChangedAt = new Date();
  }
  // The whole job done (17 Dec 2026, Rich: "no way to mark Jobs as complete once delivery has been
  // confirmed"). Only once Delivery is marked complete; it then leaves the build board. Reopen puts it back.
  if (has("complete")) {
    if (body.complete === true) {
      if (job.status === "cancelled") return NextResponse.json({ error: "This job is cancelled" }, { status: 400 });
      if (job.stage && !job.stageRows.some(r => r.status === "done")) return NextResponse.json({ error: "Mark Delivery as complete first" }, { status: 400 });
      data.status = "complete";
    } else if (body.complete === false) {
      if (job.status === "complete") data.status = "active";
    } else return NextResponse.json({ error: "Complete is true or false" }, { status: 400 });
  }
  if (Object.keys(data).length) await prisma.job.update({ where: { id }, data });
  return NextResponse.json({ seeMoney: v.seeMoney, job: await loadJob(id, v) });
}
