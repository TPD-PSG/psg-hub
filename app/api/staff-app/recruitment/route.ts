// Phone app stage 7m (11 Dec 2026): Recruitment on the phone. GET gives the open jobs I can see (as
// /recruitment/jobs does), each with how many applicants are in progress and new, jobs I'm on the hiring
// team for first, and the recruitment tasks given to me. ?job=ID gives that job's board (as the website's
// board) plus which stages email the applicant on reaching them, so the phone can say so before a move.
// Everything else uses the Hub's own /api/recruitment routes.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { listJobs, myCompanies, recMe } from "@/lib/recruitment";
import { getBoard } from "@/lib/recruitmentBoard";
import { hiringTeam } from "@/lib/recruitmentMail";
import { parseStageActions } from "@/lib/recruitmentCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Staff only" }, { status: me.status });
  const jobId = Number(new URL(req.url).searchParams.get("job"));

  if (jobId) {
    const board = await getBoard(me, jobId);
    if (!board) return NextResponse.json({ error: "That job isn't there" }, { status: 404 });
    const job = await prisma.recJob.findUnique({ where: { id: jobId }, select: { stageActions: true, company: { select: { id: true } } } });
    const actions = parseStageActions(job?.stageActions);
    const ids = Object.values(actions).map(a => a?.emailTemplateId).filter((x): x is number => !!x);
    const names = new Map(ids.length ? (await prisma.recEmailTemplate.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map(t => [t.id, t.name]) : []);
    const emails: Record<string, string> = {};
    for (const [stage, a] of Object.entries(actions)) if (a?.emailTemplateId && names.has(a.emailTemplateId)) emails[stage] = names.get(a.emailTemplateId)!;
    const scorecards = Object.entries(actions).filter(([, a]) => a?.scorecard).map(([s]) => s);
    return NextResponse.json({ ...board, templates: undefined, emails, scorecards });
  }

  const list = await listJobs(me, null, "current");
  const jobIds = list.jobs.map(j => j.id);
  const [counts, teams, tasks] = await Promise.all([
    jobIds.length ? prisma.recApplicant.groupBy({ by: ["jobId", "stage"], where: { jobId: { in: jobIds }, status: "active" }, _count: { _all: true } }) : [],
    jobIds.length ? prisma.recJob.findMany({ where: { id: { in: jobIds } }, select: { id: true, hiringManagerId: true, teamIds: true } }) : [],
    prisma.recTask.findMany({
      where: { assigneeId: me.userId, doneAt: null },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 50,
      select: { id: true, title: true, dueAt: true, applicant: { select: { id: true, name: true, job: { select: { title: true, companyId: true } } } } },
    }),
  ]);
  const mine = new Set(teams.filter(t => hiringTeam(t).includes(me.userId)).map(t => t.id));
  const mineCompanies = new Set((await myCompanies(me)).map(c => c.id));
  const jobs = list.jobs.map(j => {
    const rows = counts.filter(c => c.jobId === j.id);
    return {
      id: j.id, title: j.title, company: j.company, code: j.code, location: j.location, state: j.state, closingDate: j.closingDate,
      hiringManager: j.hiringManager, numberToHire: j.numberToHire, mine: mine.has(j.id),
      active: rows.reduce((n, r) => n + r._count._all, 0), fresh: rows.find(r => r.stage === "new")?._count._all ?? 0,
    };
  }).sort((a, b) => Number(b.mine) - Number(a.mine));
  return NextResponse.json({
    jobs,
    tasks: tasks.filter(t => mineCompanies.has(t.applicant.job.companyId)).map(t => ({
      id: t.id, title: t.title, dueAt: t.dueAt ? t.dueAt.toISOString().slice(0, 10) : null, applicantId: t.applicant.id, name: t.applicant.name, job: t.applicant.job.title,
    })),
  });
}
