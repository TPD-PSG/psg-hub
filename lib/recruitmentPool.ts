// Recruitment stage 6 (build plan, 10 Dec 2026): the job-board feeds (Indeed, LinkedIn), the talent
// pool (people who agreed to "any job", with a link to agree again), reports (by stage and source,
// days to hire) and automatic deletion on the keeping rules (this job only: 6 months after the job
// closes; talent pool: 12 months after they agreed; both settings). Hired people are never deleted
// here: they're kept with their staff record.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { removeFile } from "@/lib/storage";
import {
  DEFAULT_STAGES, KEEP_SETTING, STATUS_LABEL, addMonths, daysBetween, deleteDue, indeedXml, linkedinXml, median, parseKeep, sourceLabel,
  type FeedItem, type Keep,
} from "@/lib/recruitmentCore";
import { careersFeed } from "@/lib/recruitmentCareers";
import { sendToApplicant } from "@/lib/recruitmentMail";
import { myCompanies, type RecMe } from "@/lib/recruitment";
import { hubUrl } from "@/lib/recruitmentOffers";

type Err = { error: string; status: number };
const err = (error: string, status = 400): Err => ({ error, status });
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
export const LINKEDIN_SETTING = "rec_linkedin_company_ids";

// ── Settings ────────────────────────────────────────────────────────────────────────────────

export async function getKeep(): Promise<Keep> {
  return parseKeep((await prisma.setting.findUnique({ where: { key: KEEP_SETTING } }))?.value);
}
async function linkedinIds(): Promise<Record<string, string>> {
  try {
    const v = JSON.parse((await prisma.setting.findUnique({ where: { key: LINKEDIN_SETTING } }))?.value ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function boardSettings(me: RecMe) {
  const keep = await getKeep();
  const due = me.role === "admin" ? (await dueForDeletion()).length : 0;
  return { admin: me.role === "admin", keep, due, linkedin: await linkedinIds(), feeds: { indeed: hubUrl("/api/careers/indeed.xml"), linkedin: hubUrl("/api/careers/linkedin.xml") } };
}
export type RecBoardSettings = Awaited<ReturnType<typeof boardSettings>>;

export async function saveBoardSettings(me: RecMe, b: Record<string, unknown>) {
  if (me.role !== "admin") return err("Only admins change these", 403);
  const k = b.keep as Record<string, unknown> | undefined;
  if (k) {
    const j = Number(k.jobOnlyMonths), t = Number(k.talentPoolMonths);
    if (![j, t].every(n => Number.isInteger(n) && n >= 1 && n <= 60)) return err("Months must be whole numbers from 1 to 60");
    await prisma.setting.upsert({ where: { key: KEEP_SETTING }, update: { value: JSON.stringify({ jobOnlyMonths: j, talentPoolMonths: t }) }, create: { key: KEEP_SETTING, value: JSON.stringify({ jobOnlyMonths: j, talentPoolMonths: t }) } });
  }
  const l = b.linkedin as Record<string, unknown> | undefined;
  if (l) {
    const clean: Record<string, string> = {};
    for (const code of ["PSG", "TWS"]) {
      const v = typeof l[code] === "string" ? (l[code] as string).trim() : "";
      if (v && !/^\d{3,15}$/.test(v)) return err("A LinkedIn company id is a number (from your LinkedIn page's admin address)");
      if (v) clean[code] = v;
    }
    await prisma.setting.upsert({ where: { key: LINKEDIN_SETTING }, update: { value: JSON.stringify(clean) }, create: { key: LINKEDIN_SETTING, value: JSON.stringify(clean) } });
  }
  return { ok: true as const };
}

// ── Job-board feeds ─────────────────────────────────────────────────────────────────────────

const SITE = { PSG: () => process.env.PSG_SITE_URL || "https://production-solutions.group", TWS: () => process.env.TWS_SITE_URL || "https://www.workshop-stoke.co.uk" };

async function feedItems(via: "indeed" | "linkedin"): Promise<FeedItem[]> {
  return (await careersFeed(null)).map(j => {
    const tws = j.company.code === "TWS";
    const base = (tws ? SITE.TWS() : SITE.PSG()).replace(/\/+$/, "");
    return {
      slug: j.slug, title: j.title, company: j.company.name, code: j.company.code, location: j.location, employmentType: j.employmentType, salary: j.salary,
      advert: j.advert, postedAt: j.postedAt, closingDate: j.closingDate, url: `${base}/careers/${j.slug}?via=${via}`,
    };
  });
}
export const indeedFeed = async () => indeedXml(await feedItems("indeed"), SITE.PSG());
export const linkedinFeed = async () => linkedinXml(await feedItems("linkedin"), await linkedinIds(), SITE.PSG());

// ── Talent pool ─────────────────────────────────────────────────────────────────────────────

export async function talentPool(me: RecMe, q: string | null, code: string | null) {
  const companies = (await myCompanies(me)).filter(c => !code || c.code === code);
  const keep = await getKeep();
  const rows = await prisma.recApplicant.findMany({
    where: { consent: "any", status: { not: "hired" }, job: { companyId: { in: companies.map(c => c.id) } } },
    orderBy: { consentAt: "desc" },
    select: { id: true, name: true, email: true, stage: true, status: true, consent: true, consentAt: true, consentAskedAt: true, experience: true, source: true, createdAt: true, job: { select: { id: true, title: true, status: true, closedAt: true, company: { select: { code: true } } } }, scorecards: { select: { overall: true } } },
  });
  const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const open = await prisma.recJob.findMany({ where: { status: "open", companyId: { in: companies.map(c => c.id) } }, select: { id: true, title: true, company: { select: { code: true } } }, orderBy: { title: "asc" } });
  return {
    keep,
    openJobs: open.map(j => ({ id: j.id, title: j.title, company: j.company.code })),
    people: rows
      .filter(r => !words.length || words.every(w => `${r.name} ${r.job.title} ${r.experience ?? ""}`.toLowerCase().includes(w)))
      .map(r => {
        const due = deleteDue(r, keep);
        const scores = r.scorecards.map(s => s.overall);
        return {
          id: r.id, name: r.name, appliedFor: r.job.title, company: r.job.company.code, jobId: r.job.id, status: STATUS_LABEL[r.status] ?? r.status, stage: r.stage,
          source: sourceLabel(r.source), agreedAt: r.consentAt.toISOString(), askedAt: iso(r.consentAskedAt), deleteOn: due ? due.at.toISOString() : null,
          score: scores.length ? Math.round((scores.reduce((x, y) => x + y, 0) / scores.length) * 10) / 10 : null,
          roles: (() => { try { return (JSON.parse(r.experience ?? "[]") as { role?: string }[]).map(e => e.role).filter(Boolean).slice(0, 3) as string[]; } catch { return []; } })(),
        };
      }),
  };
}
export type RecTalentPool = Awaited<ReturnType<typeof talentPool>>;

async function poolPerson(me: RecMe, id: number) {
  const a = Number.isInteger(id) ? await prisma.recApplicant.findUnique({ where: { id }, include: { job: { select: { companyId: true, title: true, company: { select: { name: true } } } }, files: true } }) : null;
  if (!a || a.consent !== "any" || !(await myCompanies(me)).some(c => c.id === a.job.companyId)) return null;
  return a;
}

/** Put someone from the pool on another open job's board (a new application, their CV and answers copied). */
export async function addToJob(me: RecMe, id: number, jobId: number) {
  const a = await poolPerson(me, id);
  if (!a) return err("Not found", 404);
  const job = await prisma.recJob.findUnique({ where: { id: jobId }, select: { id: true, title: true, status: true, companyId: true } });
  if (!job || job.status !== "open" || !(await myCompanies(me)).some(c => c.id === job.companyId)) return err("Choose an open job");
  if (await prisma.recApplicant.count({ where: { jobId, email: a.email } })) return err("They're already on that job");
  const n = await prisma.recApplicant.create({
    data: {
      jobId, name: a.name, email: a.email, phone: a.phone, address: a.address, portfolio: a.portfolio, rightToWork: a.rightToWork, experience: a.experience,
      consent: "any", consentAt: a.consentAt, deleteAfter: a.deleteAfter, source: "talent_pool", addedById: me.userId,
      files: { create: a.files.filter(f => f.kind !== "right_to_work").map(f => ({ kind: f.kind, name: f.name, mime: f.mime, size: f.size, fileKey: f.fileKey, fileData: f.fileData })) },
      events: { create: { userId: me.userId, kind: "added", toStage: "new", text: `Added from the talent pool (applied for ${a.job.title} before)` } },
    },
  });
  await prisma.recApplicantEvent.create({ data: { applicantId: a.id, userId: me.userId, kind: "pool", text: `Put forward for ${job.title} from the talent pool` } });
  return { ok: true as const, id: n.id };
}

/** Email them a link to agree again to stay in the talent pool for another period. */
export async function askToStay(me: RecMe, id: number) {
  const a = await poolPerson(me, id);
  if (!a) return err("Not found", 404);
  const code = a.consentCode ?? crypto.randomBytes(18).toString("base64url");
  await prisma.recApplicant.update({ where: { id }, data: { consentCode: code, consentAskedAt: new Date() } });
  const keep = await getKeep();
  const link = hubUrl(`/stay/${code}`);
  const r = await sendToApplicant(a.email, a.job.company.name, `Can we keep your details? ${a.job.company.name}`,
    `Hello ${a.name.split(/\s+/)[0]},\n\nWhen you applied for ${a.job.title}, you said we could keep your details in case another job came up. We'd like to keep them for another ${keep.talentPoolMonths} months.\n\nIf that's OK, please say so here:\n${link}\n\nIf you'd rather we didn't, you don't need to do anything: we'll delete your details on the date we told you.\n\n${a.job.company.name}`);
  await prisma.recApplicantEvent.create({ data: { applicantId: id, userId: me.userId, kind: "pool", text: r === "sent" ? "Asked to agree again to stay in the talent pool" : "Link to agree again made, but not emailed (email isn't set up for this address)" } });
  return { ok: true as const, emailed: r === "sent", link };
}

export async function publicStay(code: string) {
  const a = code && code.length < 80 ? await prisma.recApplicant.findUnique({ where: { consentCode: code }, select: { name: true, consentAt: true, job: { select: { company: { select: { name: true, code: true } } } } } }) : null;
  if (!a) return null;
  const keep = await getKeep();
  return { name: a.name.split(/\s+/)[0], company: a.job.company.name, code: a.job.company.code, until: addMonths(a.consentAt, keep.talentPoolMonths).toISOString(), months: keep.talentPoolMonths };
}

export async function agreeToStay(code: string, yes: boolean) {
  const a = code && code.length < 80 ? await prisma.recApplicant.findUnique({ where: { consentCode: code }, select: { id: true, consentAt: true } }) : null;
  if (!a) return err("This link isn't working any more", 404);
  const keep = await getKeep();
  if (!yes) {
    // "Please delete my details now": deleted straight away (their right to erasure), kept only as a count
    await deleteApplicants([a.id], "talent_pool");
    return { ok: true as const, deleted: true };
  }
  const now = new Date();
  await prisma.recApplicant.update({ where: { id: a.id }, data: { consent: "any", consentAt: now, deleteAfter: addMonths(now, keep.talentPoolMonths), consentCode: null } });
  await prisma.recApplicantEvent.create({ data: { applicantId: a.id, userId: null, kind: "pool", text: `They agreed to stay in the talent pool for another ${keep.talentPoolMonths} months` } });
  return { ok: true as const, deleted: false, until: addMonths(now, keep.talentPoolMonths).toISOString() };
}

// ── Automatic deletion ─────────────────────────────────────────────────────────────────────

async function deleteApplicants(ids: number[], rule: string) {
  if (!ids.length) return { count: 0, files: 0 };
  const files = await prisma.recApplicantFile.findMany({ where: { applicantId: { in: ids } }, select: { fileKey: true } });
  // Files copied to another application (talent pool) share a stored file: keep it while one still points at it
  const keys = [...new Set(files.map(f => f.fileKey).filter((k): k is string => !!k))];
  await prisma.recApplicant.deleteMany({ where: { id: { in: ids } } });
  let removed = 0;
  for (const k of keys) {
    if (await prisma.recApplicantFile.count({ where: { fileKey: k } })) continue;
    await removeFile(k).then(() => removed++).catch(() => null);
  }
  await prisma.recDeletionLog.create({ data: { rule, count: ids.length, files: removed } });
  return { count: ids.length, files: removed };
}

/** An admin deletes one applicant now (a test entry, or someone asking for their details to go, 14 Dec):
 *  the record, their files and log go, counted in the deletion log as "by_hand". Not someone hired. */
export async function deleteApplicantNow(me: RecMe, id: number) {
  if (me.role !== "admin") return err("Only an admin can delete an applicant", 403);
  const a = await prisma.recApplicant.findUnique({ where: { id }, select: { id: true, status: true, offers: { where: { status: "accepted" }, select: { id: true } } } });
  if (!a) return err("Not found", 404);
  if (a.status === "hired" || a.offers.length) return err("They've been hired: their details are kept in their staff file", 400);
  await deleteApplicants([a.id], "by_hand");
  return { ok: true as const };
}

/** Who's due for deletion now (or by a date, for the "coming up" list). */
export async function dueForDeletion(by = new Date()) {
  const keep = await getKeep();
  const rows = await prisma.recApplicant.findMany({
    where: { status: { not: "hired" }, offers: { none: { status: "accepted" } } },
    select: { id: true, consent: true, consentAt: true, status: true, job: { select: { status: true, closedAt: true } } },
  });
  return rows.map(r => ({ id: r.id, due: deleteDue(r, keep) })).filter((r): r is { id: number; due: NonNullable<ReturnType<typeof deleteDue>> } => !!r.due && r.due.at <= by);
}

/** Hourly on the live server. */
export async function runRetention(now = new Date()) {
  const due = await dueForDeletion(now);
  const jobOnly = await deleteApplicants(due.filter(d => d.due.rule === "job_only").map(d => d.id), "job_only");
  const pool = await deleteApplicants(due.filter(d => d.due.rule === "talent_pool").map(d => d.id), "talent_pool");
  return { jobOnly: jobOnly.count, talentPool: pool.count };
}

// ── Reports ────────────────────────────────────────────────────────────────────────────────

export async function recReports(me: RecMe, from: string | null, to: string | null, code: string | null) {
  const companies = (await myCompanies(me)).filter(c => !code || c.code === code);
  const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? new Date(`${from}T00:00:00Z`) : addMonths(new Date(), -12);
  const t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(`${to}T23:59:59Z`) : new Date();
  const apps = await prisma.recApplicant.findMany({
    where: { createdAt: { gte: f, lte: t }, job: { companyId: { in: companies.map(c => c.id) } } },
    select: { id: true, stage: true, status: true, source: true, createdAt: true, jobId: true, offers: { where: { status: "accepted" }, select: { signedAt: true } }, job: { select: { title: true, company: { select: { code: true } } } } },
  });
  const byStage = DEFAULT_STAGES.map(s => ({ key: s.key, label: s.label, active: apps.filter(a => a.stage === s.key && a.status === "active").length, hired: s.key === "hired" ? apps.filter(a => a.status === "hired").length : 0 }));
  const disqualified = apps.filter(a => a.status === "disqualified").length;
  const sources = [...new Set(apps.map(a => a.source))];
  const bySource = sources.map(s => {
    const mine = apps.filter(a => a.source === s);
    return { source: sourceLabel(s), applicants: mine.length, interviewed: mine.filter(a => ["interview", "task", "references", "culture_fit", "offer", "offer_accepted", "hired"].includes(a.stage)).length, hired: mine.filter(a => a.status === "hired" || a.offers.length).length };
  }).sort((a, b) => b.applicants - a.applicants);
  const hires = apps.filter(a => a.offers[0]?.signedAt).map(a => ({ id: a.id, job: a.job.title, company: a.job.company.code, days: daysBetween(a.createdAt, a.offers[0].signedAt!) }));
  const jobs = await prisma.recJob.findMany({
    where: { companyId: { in: companies.map(c => c.id) }, OR: [{ status: "open" }, { closedAt: { gte: f } }] },
    select: { id: true, title: true, status: true, postedAt: true, createdAt: true, closedAt: true, company: { select: { code: true } } },
    orderBy: { createdAt: "desc" },
  });
  const deletions = await prisma.recDeletionLog.groupBy({ by: ["rule"], where: { at: { gte: f, lte: t } }, _sum: { count: true } });
  const soon = await dueForDeletion(new Date(Date.now() + 30 * 86400e3));
  return {
    from: f.toISOString().slice(0, 10), to: t.toISOString().slice(0, 10), total: apps.length, disqualified, byStage, bySource,
    daysToHire: { median: median(hires.map(h => h.days)), hires: hires.sort((a, b) => a.days - b.days) },
    jobs: jobs.map(j => {
      const mine = apps.filter(a => a.jobId === j.id);
      return { id: j.id, title: j.title, company: j.company.code, status: j.status, applicants: mine.length, active: mine.filter(a => a.status === "active").length, hired: mine.filter(a => a.status === "hired" || a.offers.length).length, daysOpen: daysBetween(j.postedAt ?? j.createdAt, j.closedAt ?? new Date()) };
    }),
    deleted: { jobOnly: deletions.find(d => d.rule === "job_only")?._sum.count ?? 0, talentPool: deletions.find(d => d.rule === "talent_pool")?._sum.count ?? 0 },
    dueSoon: soon.length,
  };
}
export type RecReports = Awaited<ReturnType<typeof recReports>>;
