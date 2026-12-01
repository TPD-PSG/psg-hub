// Final Approval on the server (TWS stage rework step 5, 1 Dec 2026). The workshop (PSG staff and
// staff logins on the build) photographs each finished piece and sends it to the designer; the
// designer (their login or private link) approves it or says it requires attention. Photos are
// served by /api/approval-photos/[id], which checks who's asking.
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { notify } from "@/lib/clientPortal";
import { workshopManagers } from "@/lib/workshopCalendar";
import { APPROVAL_STATUS, answerBlock, sendBlock, inPersonBlock, finalApprovalBlock, afterAnswer, type ApprovalStatus } from "@/lib/finalApproval";
import type { Worker } from "@/lib/pieceServer";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const photoUrl = (id: number, token?: string) => `/api/approval-photos/${id}${token ? `?t=${encodeURIComponent(token)}` : ""}`;

const ROUNDS = { orderBy: { round: "asc" as const }, select: { id: true, round: true, note: true, sentAt: true, answer: true, feedback: true, answeredBy: true, answeredAt: true } };

/** Every piece of a build with where it is in Final Approval, for the workshop. */
export async function approvalsView(w: Worker) {
  const jobId = w.job.id;
  const [parts, designers] = await Promise.all([
    prisma.buildPart.findMany({ where: { jobId }, orderBy: { createdAt: "asc" }, select: { id: true, label: true, approval: { select: { id: true, status: true, round: true, approvedAt: true, approvedBy: true, rounds: ROUNDS } } } }),
    prisma.jobContact.count({ where: { jobId, role: { in: ["designer", "assistant_designer"] }, email: { not: null } } }),
  ]);
  return {
    me: { staff: w.staff, pm: w.pm }, hasDesigner: designers > 0,
    pieces: parts.map(p => {
      const status = (p.approval?.status ?? "todo") as ApprovalStatus;
      return {
        id: p.id, label: p.label, status, statusLabel: APPROVAL_STATUS[status], approvedAt: p.approval?.approvedAt ?? null, approvedBy: p.approval?.approvedBy ?? null,
        rounds: (p.approval?.rounds ?? []).map(r => ({ ...r, url: photoUrl(r.id) })),
        sendWhy: sendBlock(status), inPersonWhy: inPersonBlock(status, w.pm, "x"),
      };
    }),
    stageBlock: finalApprovalBlock(parts.map(p => ({ status: p.approval?.status ?? null }))),
  };
}

/** What the designer sees: pieces sent to them, waiting or answered. */
export async function portalPieces(jobId: number, token?: string) {
  const rows = await prisma.pieceApproval.findMany({ where: { part: { jobId }, round: { gt: 0 } }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, round: true, approvedAt: true, approvedBy: true, part: { select: { id: true, label: true } }, rounds: ROUNDS } });
  return rows.map(a => ({
    id: a.part.id, label: a.part.label, status: a.status, statusLabel: APPROVAL_STATUS[a.status as ApprovalStatus] ?? a.status, waiting: a.status === "with_designer",
    approvedAt: a.approvedAt, approvedBy: a.approvedBy, round: a.round,
    rounds: a.rounds.map(r => ({ round: r.round, note: r.note, sentAt: r.sentAt, answer: r.answer, feedback: r.feedback, answeredBy: r.answeredBy, answeredAt: r.answeredAt, url: photoUrl(r.id, token) })),
  }));
}

/** Send a piece to the designer with a photo of it finished (again, after attention). */
export async function sendForApproval(w: Worker, partId: number, file: File, note: string | null): Promise<{ ok: true } | { error: string; status: number }> {
  const part = await prisma.buildPart.findUnique({ where: { id: partId }, select: { id: true, jobId: true, label: true, approval: { select: { id: true, status: true, round: true } } } });
  if (!part || part.jobId !== w.job.id) return { error: "Not found", status: 404 };
  const why = sendBlock(part.approval?.status ?? "todo");
  if (why) return { error: why, status: 409 };
  if (!PHOTO_TYPES.includes(file.type)) return { error: "Photos must be JPEG, PNG or WebP", status: 400 };
  if (file.size > 10 * 1024 * 1024) return { error: "The photo must be under 10 MB", status: 400 };
  const stored = await saveFile("approval-photos", file.name || "piece.jpg", await file.arrayBuffer(), file.type);
  const round = (part.approval?.round ?? 0) + 1;
  const a = part.approval
    ? await prisma.pieceApproval.update({ where: { id: part.approval.id }, data: { status: "with_designer", round }, select: { id: true } })
    : await prisma.pieceApproval.create({ data: { partId, status: "with_designer", round }, select: { id: true } });
  await prisma.pieceApprovalRound.create({ data: { approvalId: a.id, round, fileKey: stored.key, data: stored.base64, mime: file.type, note, sentById: w.userId } });
  const { tellDesigners } = await import("@/lib/sampleServer");
  await tellDesigners(w.job.id, `${part.label} is finished${round > 1 ? " and has been put right" : ""}: please approve it, or say what needs attention.${note ? ` The workshop says: “${note}”` : ""}`, "pieces");
  return { ok: true };
}

/** The PM records an approval given in person. */
export async function approveInPerson(w: Worker, partId: number, by: string | null): Promise<{ ok: true } | { error: string; status: number }> {
  const part = await prisma.buildPart.findUnique({ where: { id: partId }, select: { id: true, jobId: true, approval: { select: { id: true, status: true } } } });
  if (!part || part.jobId !== w.job.id) return { error: "Not found", status: 404 };
  const why = inPersonBlock(part.approval?.status ?? "todo", w.pm, by);
  if (why) return { error: why, status: w.pm ? 400 : 403 };
  const label = `${by!.slice(0, 80)} (in person, recorded by ${w.name || "the PM"})`.slice(0, 120);
  const data = { status: "approved", approvedAt: new Date(), approvedBy: label };
  if (part.approval) await prisma.pieceApproval.update({ where: { id: part.approval.id }, data });
  else await prisma.pieceApproval.create({ data: { partId, ...data } });
  return { ok: true };
}

/** The designer answers: approved, or requires attention with feedback. */
export async function answerApproval(jobId: number, partId: number, b: Record<string, unknown>, byName: string): Promise<{ ok: true } | { error: string; status: number }> {
  const a = await prisma.pieceApproval.findFirst({ where: { partId, part: { jobId } }, select: { id: true, status: true, round: true, part: { select: { label: true } }, rounds: { where: {}, orderBy: { round: "desc" }, take: 1, select: { id: true, sentById: true } } } });
  if (!a) return { error: "Not found", status: 404 };
  const feedback = typeof b.feedback === "string" && b.feedback.trim() ? b.feedback.trim().slice(0, 3000) : null;
  const why = answerBlock(a.status, b.answer, feedback);
  if (why) return { error: why, status: a.status !== "with_designer" ? 409 : 400 };
  const answer = b.answer as "approved" | "attention";
  const now = new Date();
  if (a.rounds[0]) await prisma.pieceApprovalRound.update({ where: { id: a.rounds[0].id }, data: { answer, feedback, answeredBy: byName.slice(0, 120), answeredAt: now } });
  await prisma.pieceApproval.update({ where: { id: a.id }, data: { status: afterAnswer(answer), ...(answer === "approved" ? { approvedAt: now, approvedBy: byName.slice(0, 120) } : {}) } });
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { entityId: true, pmUserId: true, entity: { select: { slug: true } } } });
  if (job?.entityId) {
    const to = [a.rounds[0]?.sentById ?? null, ...(job.pmUserId ? [job.pmUserId] : await workshopManagers(job.entityId))];
    await notify(to, { title: `${byName} ${answer === "approved" ? "approved" : "says needs attention:"} ${a.part.label}`, body: feedback, link: job.entity?.slug ? `/spaces/${job.entity.slug}/jobs/${jobId}/stage/final_approval` : null, kind: "designer_answered" });
  }
  return { ok: true };
}

/** Why the Final Approval stage can't be completed yet, or null. */
export async function finalApprovalCheck(jobId: number) {
  const parts = await prisma.buildPart.findMany({ where: { jobId }, select: { approval: { select: { status: true } } } });
  return finalApprovalBlock(parts.map(p => ({ status: p.approval?.status ?? null })));
}
