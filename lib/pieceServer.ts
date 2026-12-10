// Piece work on the server (TWS stage rework step 4, 1 Dec 2026). Who may work on a build's
// pieces: PSG staff who can open its workshop space, and staff logins (freelancers of the workshop)
// who are on the build, either in its Staffing or planned on one of its parts. The PM (the build's
// project manager, else the workshop managers, and admins) answers questions and signs off scenic.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canSeeCompanyRecord } from "@/lib/spaces";
import { isWorkshopManager, workshopManagers } from "@/lib/workshopCalendar";
import { notify } from "@/lib/clientPortal";
import { departmentFor, DEPARTMENTS } from "@/lib/staffing";
import { departmentsFor, DEFAULT_CHECKS, completeBlock, submitBlock, workStageBlock, type WorkStage } from "@/lib/pieceWork";
import { myJobIds } from "@/lib/myWork";

export type Worker = { userId: number; name: string; email: string | null; role: string; staff: boolean; pm: boolean; job: { id: number; title: string; entityId: number; pmUserId: number | null; slug: string | null } };

/** The signed-in person, if they may work on this build's pieces. */
export async function workerFor(jobId: number): Promise<Worker | { error: NextResponse }> {
  const u = (await auth())?.user as { id?: string; role?: string; email?: string; name?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const job = Number.isInteger(jobId) ? await prisma.job.findUnique({ where: { id: jobId }, select: { id: true, title: true, entityId: true, pmUserId: true, entity: { select: { slug: true } } } }) : null;
  if (!job?.entityId) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const userId = Number(u.id), role = u.role ?? "member";
  const j = { id: job.id, title: job.title, entityId: job.entityId, pmUserId: job.pmUserId, slug: job.entity?.slug ?? null };
  if ((role === "admin" || role === "member") && (await canSeeCompanyRecord({ id: userId, role }, job.entityId))) {
    // The PM: the build's project manager; workshop managers and admins can always step in
    const pm = job.pmUserId === userId || (await isWorkshopManager(userId, role, job.entityId));
    return { userId, name: u.name ?? "", email: u.email?.toLowerCase() ?? null, role, staff: true, pm, job: j };
  }
  if (role === "freelancer") {
    const email = u.email?.toLowerCase();
    const onStaffing = email ? await prisma.buildStaff.count({ where: { jobId, profile: { email, entityId: job.entityId, archived: false } } }) : 0;
    if (onStaffing || (await myJobIds(userId, job.entityId)).includes(jobId)) return { userId, name: u.name ?? "", email: email ?? null, role, staff: false, pm: false, job: j };
  }
  return { error: NextResponse.json({ error: "This build isn't yours" }, { status: 403 }) };
}

/** Make sure each piece has its work for a stage: the departments its quoted labour is for. */
export async function ensureWork(jobId: number, stage: WorkStage) {
  const parts = await prisma.buildPart.findMany({ where: { jobId }, select: { id: true, stages: { select: { discipline: { select: { name: true } } } }, work: { select: { department: true } } } });
  const want = departmentsFor(stage);
  for (const p of parts) {
    const depts = new Set(p.stages.map(s => departmentFor(s.discipline.name)).filter((d): d is NonNullable<typeof d> => !!d && want.includes(d)));
    for (const d of depts) if (!p.work.some(w => w.department === d)) await addWork(p.id, d);
  }
}
export async function addWork(partId: number, department: string) {
  return prisma.pieceWork.create({ data: { partId, department, checks: { create: (DEFAULT_CHECKS[department] ?? []).map((text, i) => ({ text, sortOrder: i })) } } });
}

const fileUrl = (id: number) => `/api/piece-files/${id}`;

/** A build's pieces for the Build or Scenic stage, as the worker sees them. */
export async function piecesView(w: Worker, stage: WorkStage) {
  const jobId = w.job.id;
  await ensureWork(jobId, stage);
  const depts = departmentsFor(stage);
  const [parts, pm, heads] = await Promise.all([
    prisma.buildPart.findMany({
      where: { jobId }, orderBy: { createdAt: "asc" },
      select: {
        id: true, label: true,
        work: { where: { department: { in: [...depts] } }, include: { checks: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } },
        pieceFiles: { select: { id: true, kind: true, name: true, mime: true, expiresAt: true, createdAt: true }, orderBy: { createdAt: "asc" } },
        issues: { where: { department: { in: [...depts] } }, orderBy: { createdAt: "desc" } },
        samples: stage === "scenic" ? { where: { status: "approved" }, select: { id: true, name: true, approvedImageId: true } } : false,
      },
    }),
    w.job.pmUserId ? prisma.user.findUnique({ where: { id: w.job.pmUserId }, select: { id: true, name: true } }) : null,
    prisma.buildStaff.findMany({ where: { jobId, head: true }, select: { department: true, profile: { select: { name: true } } } }),
  ]);
  const people = new Map((await prisma.user.findMany({ where: { id: { in: parts.flatMap(p => [...p.issues.map(i => i.raisedById), ...p.work.flatMap(x => [x.completedById, x.submittedById])]).filter((x): x is number => !!x) } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  const allWork = parts.flatMap(p => p.work);
  // Departments the signed-in person heads on this build (they answer its questions)
  const myHeads = w.email ? (await prisma.buildStaff.findMany({ where: { jobId, head: true, profile: { email: w.email } }, select: { department: true } })).map(h => h.department) : [];
  return {
    stage, me: { userId: w.userId, staff: w.staff, pm: w.pm }, pm: pm?.name ?? null,
    heads: Object.fromEntries(heads.map(h => [h.department, h.profile.name])),
    departments: DEPARTMENTS.filter(d => depts.includes(d.key)).map(d => ({ key: d.key, label: d.label, head: d.head })),
    pieces: parts.map(p => ({
      id: p.id, label: p.label,
      files: p.pieceFiles.map(f => ({ ...f, url: fileUrl(f.id) })),
      approvedSamples: (p.samples || []).map(s => ({ id: s.id, name: s.name, url: s.approvedImageId ? `/api/sample-images/${s.approvedImageId}` : null })),
      issues: p.issues.map(i => ({ ...i, raisedBy: i.raisedById ? people.get(i.raisedById) ?? null : null, canAnswer: i.status === "open" && (w.staff || myHeads.includes(i.department)) })),
      work: p.work.map(x => {
        const open = p.issues.filter(i => i.department === x.department && i.status === "open").length;
        return {
          ...x, completedBy: x.completedById ? people.get(x.completedById) ?? null : null, submittedBy: x.submittedById ? people.get(x.submittedById) ?? null : null,
          testPhotoUrl: x.testPhotoId ? `/api/space-photos/${x.testPhotoId}` : null, submittedPhotoUrl: x.submittedPhotoId ? `/api/space-photos/${x.submittedPhotoId}` : null,
          completeWhy: completeBlock(x, x.checks, open, w.pm), submitWhy: submitBlock(x, open),
        };
      }),
    })),
    stageBlock: workStageBlock(stage, allWork),
  };
}

/** Who looks after a department's questions on this build: its head (if they have a login), else the PM. */
export async function pmUserIds(job: { entityId: number; pmUserId: number | null }) {
  return job.pmUserId ? [job.pmUserId] : await workshopManagers(job.entityId);
}
export async function headUserIds(jobId: number, department: string) {
  const head = await prisma.buildStaff.findFirst({ where: { jobId, department, head: true }, select: { profile: { select: { email: true } } } });
  if (!head?.profile.email) return [];
  return (await prisma.user.findMany({ where: { email: head.profile.email.toLowerCase(), deactivatedAt: null }, select: { id: true } })).map(u => u.id);
}

export const stageLink = (w: Worker, stage: WorkStage) => (w.job.slug ? `/spaces/${w.job.slug}/jobs/${w.job.id}/stage/${stage}` : null);

/** The PM's to-do for a piece's scenic finish: one task for the PM (else each workshop manager). */
export async function checkTasks(w: Worker, pieceLabel: string, byName: string) {
  const ids = await pmUserIds(w.job);
  const link = stageLink(w, "scenic");
  const made = [];
  for (const assigneeUserId of ids) {
    const t = await prisma.task.create({ data: { title: `Check ${pieceLabel} scenic finish`.slice(0, 200), description: `${w.job.title}: ${byName} submitted the scenic finish on ${pieceLabel} for internal checks.${link ? ` Open the build's Scenic stage: ${link}` : ""}`, assigneeUserId, priority: "high", createdByUserId: w.userId } });
    made.push(t.id);
  }
  await notify(ids, { title: `Check ${pieceLabel} scenic finish`, body: `${w.job.title} · submitted by ${byName}`, link, kind: "scenic_check" });
  return made;
}

export { notify };

async function workCheck(jobId: number, stage: WorkStage) {
  await ensureWork(jobId, stage);
  return workStageBlock(stage, await prisma.pieceWork.findMany({ where: { part: { jobId }, department: { in: [...departmentsFor(stage)] } }, select: { department: true, status: true } }));
}
/** Why the Build stage can't be completed yet, or null. */
export const buildWorkCheck = (jobId: number) => workCheck(jobId, "build");
/** Why the Scenic stage can't be completed yet, or null. */
export const scenicWorkCheck = (jobId: number) => workCheck(jobId, "scenic");

/** A piece and its build, for the person working on it. */
export async function workerForPart(partId: number) {
  const p = Number.isInteger(partId) ? await prisma.buildPart.findUnique({ where: { id: partId }, select: { id: true, label: true, jobId: true } }) : null;
  if (!p) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const w = await workerFor(p.jobId);
  if ("error" in w) return w;
  return { w, part: p };
}
/** A piece of work and its build, for the person working on it. */
export async function workerForWork(workId: number) {
  const x = Number.isInteger(workId) ? await prisma.pieceWork.findUnique({ where: { id: workId }, include: { checks: true, part: { select: { id: true, label: true, jobId: true } } } }) : null;
  if (!x) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const w = await workerFor(x.part.jobId);
  if ("error" in w) return w;
  return { w, work: x };
}
