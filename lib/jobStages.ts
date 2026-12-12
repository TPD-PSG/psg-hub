// A build's stages on the server (TWS stage rework, 1 Dec 2026). Builds from before the rework
// get their rows the first time they're read, from their single stage. Every change keeps the
// headline (Job.stage) up to date and is noted on the build's log.
import { prisma } from "@/lib/prisma";
import { BUILD_STAGES, buildStageLabel, headline, normStage, startBlock, statesFromLegacy, moveTo, stageIndex, type BuildStage, type StageState } from "@/lib/buildStages";
import { gateBlockers } from "@/lib/drawings";
import { confirmPencils } from "@/lib/buildParts";
import { staffingCompleteCheck } from "@/lib/staffServer";
import { samplingCompleteCheck } from "@/lib/sampleServer";
import { buildWorkCheck, scenicWorkCheck } from "@/lib/pieceServer";
import { finalApprovalCheck } from "@/lib/approvalServer";
import { packagedCheck } from "@/lib/packageServer";
import { finishedCheck } from "@/lib/deliveryServer";
import { confirmAlertIfDue } from "@/lib/confirmAlerts";
import { promptBillAfter } from "@/lib/twsBilling";

/** What a stage needs before it can be marked complete (null = nothing more). */
const COMPLETE_CHECKS: Partial<Record<BuildStage, (jobId: number) => Promise<string | null>>> = {
  staffing: staffingCompleteCheck, // everyone booked
  sampling: samplingCompleteCheck, // every sample approved by the designer
  build: buildWorkCheck, // every piece's carpentry, fabrication and prop making complete
  scenic: scenicWorkCheck, // every piece's scenic finish signed off by the PM
  final_approval: finalApprovalCheck, // every piece approved by the designer
  packaged: packagedCheck, // every piece packed, labelled and photographed
  finished: finishedCheck, // every piece complete at every stage (all green)
};

export type StageRow = { stage: BuildStage; label: string; together: boolean; status: "open" | "done" | "todo"; openedAt: string | null; completedAt: string | null; openedBy: string | null; completedBy: string | null; notes: string | null; canStart: boolean; why: string | null; completeWhy: string | null };

const SELECT = { stage: true, status: true, openedAt: true, completedAt: true, notes: true, openedBy: { select: { name: true } }, completedBy: { select: { name: true } } } as const;

/** The build's stage rows, made from its single stage if it predates the rework. */
export async function ensureStages(jobId: number) {
  const rows = await prisma.jobStage.findMany({ where: { jobId }, select: SELECT });
  if (rows.length) return rows;
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { stage: true, stageChangedAt: true } });
  const states = statesFromLegacy(job?.stage);
  if (!states.length) return rows;
  const when = job?.stageChangedAt ?? new Date();
  await prisma.jobStage.createMany({ data: states.map(s => ({ jobId, stage: s.stage, status: s.status, openedAt: when, completedAt: s.status === "done" ? when : null })) });
  return prisma.jobStage.findMany({ where: { jobId }, select: SELECT });
}

/** Every stage in order, with where the build is in it and whether it can be started now. */
export async function stagesFor(jobId: number): Promise<StageRow[]> {
  const rows = await ensureStages(jobId);
  const states: StageState[] = rows.map(r => ({ stage: r.stage, status: r.status as "open" | "done" }));
  const completeWhy = new Map<string, string | null>();
  for (const r of rows) { const check = COMPLETE_CHECKS[r.stage as BuildStage]; if (check && r.status === "open") completeWhy.set(r.stage, await check(jobId)); }
  return BUILD_STAGES.map(s => {
    const r = rows.find(x => normStage(x.stage) === s.key);
    const why = r ? null : startBlock(s.key, states);
    return {
      stage: s.key, label: s.label, together: s.together, status: (r?.status as "open" | "done") ?? "todo",
      openedAt: r?.openedAt.toISOString() ?? null, completedAt: r?.completedAt?.toISOString() ?? null,
      openedBy: r?.openedBy?.name ?? null, completedBy: r?.completedBy?.name ?? null, notes: r?.notes ?? null,
      canStart: !r && !why, why, completeWhy: completeWhy.get(s.key) ?? null,
    };
  });
}

/** Keep Job.stage (the headline) in step with the rows; returns it. */
export async function syncHeadline(jobId: number) {
  const rows = await prisma.jobStage.findMany({ where: { jobId }, select: { stage: true, status: true } });
  const h = headline(rows.map(r => ({ stage: r.stage, status: r.status as "open" | "done" })));
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { stage: true } });
  if (job && job.stage !== h) await prisma.job.update({ where: { id: jobId }, data: { stage: h, stageChangedAt: new Date() } });
  return h;
}

/** Stages from Build onwards wait for the drawings to be signed off (admins can override). */
export const gated = (stage: BuildStage) => stageIndex(stage) >= stageIndex("build");

type Who = { userId: number; role: string };
export type StageResult = { ok: true } | { error: string; status: number; blockers?: { label: string; rev: string }[]; canOverride?: boolean };

async function gateCheck(jobId: number, stage: BuildStage, who: Who, override?: { reason: string }): Promise<StageResult> {
  if (!gated(stage)) return { ok: true };
  const blockers = await gateBlockers(jobId);
  if (!blockers.length) return { ok: true };
  const reason = override?.reason.trim() ?? "";
  if (who.role !== "admin" || !reason) {
    return { error: `Drawings aren't signed off yet: ${blockers.map(b => `${b.label} rev ${b.rev}`).join(", ")}`, status: 409, blockers, canOverride: who.role === "admin" };
  }
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
  await prisma.jobLog.create({ data: { jobId, kind: "gate_override", userId: who.userId, text: `${me?.name ?? "An admin"} started ${buildStageLabel(stage)} before sign-off (${blockers.map(b => `${b.label} rev ${b.rev}`).join(", ")}). Reason: ${reason.slice(0, 500)}` } });
  return { ok: true };
}

const log = (jobId: number, userId: number, text: string) => prisma.jobLog.create({ data: { jobId, kind: "stage", userId, text } });

/** Start a stage (several "together" stages can run at once). */
export async function startStage(jobId: number, stage: BuildStage, who: Who, override?: { reason: string }): Promise<StageResult> {
  const rows = await ensureStages(jobId);
  const why = startBlock(stage, rows.map(r => ({ stage: r.stage, status: r.status as "open" | "done" })));
  if (why) return { error: why, status: 409 };
  const g = await gateCheck(jobId, stage, who, override);
  if ("error" in g) return g;
  // Quote and Confirmation are one at a time: starting Confirmation closes the Quote
  if (stage === "confirmation") await closeEarlier(jobId, stage, who.userId);
  await prisma.jobStage.create({ data: { jobId, stage, openedById: who.userId } });
  await log(jobId, who.userId, `Started ${buildStageLabel(stage)}`);
  await afterChange(jobId, who.userId);
  return { ok: true };
}

/** Mark a stage as complete. Completing Quote starts Confirmation; Finished starts Delivery. */
export async function completeStage(jobId: number, stage: BuildStage, who: Who): Promise<StageResult> {
  await ensureStages(jobId);
  const row = await prisma.jobStage.findUnique({ where: { jobId_stage: { jobId, stage } } });
  if (!row) return { error: `${buildStageLabel(stage)} hasn't been started`, status: 409 };
  if (row.status === "done") return { error: `${buildStageLabel(stage)} is already complete`, status: 409 };
  const blocked = await COMPLETE_CHECKS[stage]?.(jobId);
  if (blocked) return { error: `${buildStageLabel(stage)} can't be completed yet: ${blocked}`, status: 409 };
  await prisma.jobStage.update({ where: { id: row.id }, data: { status: "done", completedAt: new Date(), completedById: who.userId } });
  await log(jobId, who.userId, `Marked ${buildStageLabel(stage)} as complete`);
  const next: Partial<Record<BuildStage, BuildStage>> = { quote: "confirmation", finished: "delivery" };
  const follow = next[stage];
  if (follow && !(await prisma.jobStage.count({ where: { jobId, stage: follow } }))) await prisma.jobStage.create({ data: { jobId, stage: follow, openedById: who.userId } });
  await afterChange(jobId, who.userId);
  return { ok: true };
}

/** Reopen a completed stage (it goes back under way). */
export async function reopenStage(jobId: number, stage: BuildStage, who: Who): Promise<StageResult> {
  const row = await prisma.jobStage.findUnique({ where: { jobId_stage: { jobId, stage } } });
  if (!row || row.status !== "done") return { error: `${buildStageLabel(stage)} isn't complete`, status: 409 };
  await prisma.jobStage.update({ where: { id: row.id }, data: { status: "open", completedAt: null, completedById: null } });
  await log(jobId, who.userId, `Reopened ${buildStageLabel(stage)}`);
  await afterChange(jobId, who.userId);
  return { ok: true };
}

export async function stageNotes(jobId: number, stage: BuildStage, notes: string | null): Promise<StageResult> {
  const row = await prisma.jobStage.findUnique({ where: { jobId_stage: { jobId, stage } } });
  if (!row) return { error: `Start ${buildStageLabel(stage)} before adding notes`, status: 409 };
  await prisma.jobStage.update({ where: { id: row.id }, data: { notes } });
  return { ok: true };
}

async function closeEarlier(jobId: number, stage: BuildStage, userId: number) {
  const before = BUILD_STAGES.slice(0, stageIndex(stage)).map(s => s.key);
  await prisma.jobStage.updateMany({ where: { jobId, stage: { in: before }, status: "open" }, data: { status: "done", completedAt: new Date(), completedById: userId } });
}

/**
 * Move a build "to" one stage, the old single-stage way (board arrows, the Hub's build panel, an
 * accepted quote): stages before it complete, it under way, later ones not started.
 */
export async function moveBuildTo(jobId: number, stage: BuildStage, who: Who, override?: { reason: string }): Promise<StageResult> {
  const current = await prisma.job.findUnique({ where: { id: jobId }, select: { stage: true } });
  if (normStage(current?.stage) !== stage) {
    const g = await gateCheck(jobId, stage, who, override);
    if ("error" in g) return g;
  }
  await ensureStages(jobId);
  const want = moveTo(stage);
  const have = await prisma.jobStage.findMany({ where: { jobId } });
  const now = new Date();
  for (const s of want) {
    const h = have.find(x => x.stage === s.stage);
    if (!h) await prisma.jobStage.create({ data: { jobId, stage: s.stage, status: s.status, openedById: who.userId, completedAt: s.status === "done" ? now : null, completedById: s.status === "done" ? who.userId : null } });
    else if (h.status !== s.status) await prisma.jobStage.update({ where: { id: h.id }, data: s.status === "done" ? { status: "done", completedAt: now, completedById: who.userId } : { status: "open", completedAt: null, completedById: null } });
  }
  const keep = new Set(want.map(s => s.stage));
  await prisma.jobStage.deleteMany({ where: { jobId, stage: { notIn: [...keep] } } });
  if (normStage(current?.stage) !== stage) await log(jobId, who.userId, `Moved to ${buildStageLabel(stage)}`);
  await afterChange(jobId, who.userId);
  return { ok: true };
}

/** After any change: the headline; past the Quote stage pencilled dates become bookings; once
 * Confirmation is complete, the workshop's list is emailed (once). */
async function afterChange(jobId: number, userId: number | null) {
  const before = await prisma.job.findUnique({ where: { id: jobId }, select: { stage: true } });
  const h = await syncHeadline(jobId);
  if (before?.stage === "quote" && h && h !== "quote") await confirmPencils(jobId);
  await confirmAlertIfDue(jobId, userId).catch(e => console.error("[confirm-alert]", e instanceof Error ? e.message : e));
  await promptBillAfter(jobId).catch(e => console.error("[bill-after]", e instanceof Error ? e.message : e)); // billed after: managers flag it once delivered (12 Dec 2026)
}
