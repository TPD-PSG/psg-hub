// Finished and Delivery on the server (TWS stage rework step 6, 1 Dec 2026). Finished: every piece
// as a thumbnail, green when it's complete at every stage. Delivery: the dashboard (to-be-loaded
// list, loading crew, trailers with haulier and driver, calendar events, the next trailer move).
// Everyone on the build sees both; PSG staff change the crew and trailers.
import { prisma } from "@/lib/prisma";
import { pieceMissing, finishedBlock, deliveryEvents, nextTrailerMove } from "@/lib/delivery";
import { packagesView } from "@/lib/packageServer";
import type { Worker } from "@/lib/pieceServer";

const PART_SELECT = {
  id: true, label: true,
  work: { select: { department: true, status: true, testPhotoId: true, submittedPhotoId: true } },
  approval: { select: { status: true, rounds: { orderBy: { round: "desc" as const }, take: 1, select: { id: true } } } },
  pkg: { select: { completedAt: true, photoId: true } },
  samples: { select: { status: true, approvedImageId: true } },
} as const;

type PartRow = { id: number; label: string; work: { department: string; status: string; testPhotoId: number | null; submittedPhotoId: number | null }[]; approval: { status: string; rounds: { id: number }[] } | null; pkg: { completedAt: Date | null; photoId: number | null } | null; samples: { status: string; approvedImageId: number | null }[] };

const missingOf = (p: PartRow) => pieceMissing({ work: p.work, approval: p.approval?.status ?? null, packaged: !!p.pkg?.completedAt, samples: p.samples.map(s => s.status) });

/** The best picture of a piece: packed, then its approval photo, scenic check, test assembly, approved sample. */
function thumbOf(p: PartRow): string | null {
  if (p.pkg?.photoId) return `/api/space-photos/${p.pkg.photoId}`;
  if (p.approval?.rounds[0]) return `/api/approval-photos/${p.approval.rounds[0].id}`;
  const scenic = p.work.find(w => w.submittedPhotoId)?.submittedPhotoId ?? p.work.find(w => w.testPhotoId)?.testPhotoId;
  if (scenic) return `/api/space-photos/${scenic}`;
  const s = p.samples.find(x => x.approvedImageId);
  return s ? `/api/sample-images/${s.approvedImageId}` : null;
}

/** Every piece, green or red, and whether the build can be marked finished. */
export async function finishedView(w: Worker) {
  const parts = (await prisma.buildPart.findMany({ where: { jobId: w.job.id }, orderBy: { createdAt: "asc" }, select: PART_SELECT })) as PartRow[];
  const pieces = parts.map(p => ({ id: p.id, label: p.label, thumb: thumbOf(p), missing: missingOf(p) }));
  const stage = await prisma.jobStage.findFirst({ where: { jobId: w.job.id, stage: "finished" }, select: { status: true, completedAt: true } });
  return { me: { staff: w.staff, pm: w.pm }, pieces, block: finishedBlock(pieces), finished: stage?.status === "done", finishedAt: stage?.completedAt ?? null };
}

/** Why the Finished stage can't be completed yet, or null. */
export async function finishedCheck(jobId: number) {
  const parts = (await prisma.buildPart.findMany({ where: { jobId }, select: PART_SELECT })) as PartRow[];
  return finishedBlock(parts.map(p => ({ label: p.label, missing: missingOf(p) })));
}

/** The Delivery dashboard. */
export async function deliveryView(w: Worker) {
  const jobId = w.job.id;
  const [pk, crew, trailers, job, hauliers, staff] = await Promise.all([
    packagesView(w),
    prisma.deliveryCrew.findMany({ where: { jobId }, orderBy: [{ callAt: { sort: "asc", nulls: "last" } }, { name: "asc" }] }),
    prisma.deliveryTrailer.findMany({ where: { jobId }, orderBy: [{ arriveAt: { sort: "asc", nulls: "last" } }, { trailer: "asc" }] }),
    prisma.job.findUnique({ where: { id: jobId }, select: { endDate: true, deliveryMethod: true, deliveryNotes: true } }),
    prisma.jobContact.findMany({ where: { jobId, role: "haulier" }, select: { id: true, name: true, company: true, phone: true, email: true } }),
    w.staff ? prisma.staffProfile.findMany({ where: { entityId: w.job.entityId, archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, phone: true, email: true } }) : Promise.resolve([]),
  ]);
  const events = deliveryEvents({ trailers, crew, loads: pk.toLoad.map(l => ({ piece: l.piece, loadingAt: l.loadingAt })), dueOut: job?.endDate ?? null });
  return {
    me: pk.me, toLoad: pk.toLoad, totalKg: pk.totalKg, crew, trailers, hauliers, staff,
    dueOut: job?.endDate ?? null, deliveryMethod: job?.deliveryMethod ?? null, deliveryNotes: job?.deliveryNotes ?? null,
    events, next: nextTrailerMove(events, new Date()),
  };
}

