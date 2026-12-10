// Recruitment stage 3 (build plan, 10 Dec 2026): the applicants board for each job and the list across
// all jobs. Applicants move through the job's stages (the 10 from Sage, some switched off per job, never
// reordered), one at a time or in bulk; they can be emailed in bulk, or disqualified with a reason and a
// chosen email. Every move is logged. Hub staff who can see the job's company.
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { saveFile } from "@/lib/storage";
import {
  CV_TYPES, DISQUALIFY_REASONS, MAX_CV_BYTES, SOURCES, STATUS_LABEL, csvCell, fillTemplate, isStage, jobStages, parseStagesOff, sourceLabel, stageLabel,
  stagesOffError, textToHtml, type ApplicantFilters, type StageKey,
} from "@/lib/recruitmentCore";
import { REC_FROM } from "@/lib/recruitmentCareers";
import { myCompanies, type RecMe } from "@/lib/recruitment";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
type Err = { error: string; status: number };
const err = (error: string, status = 400): Err => ({ error, status });

async function namesOf(ids: (number | null | undefined)[]) {
  const want = [...new Set(ids.filter((n): n is number => typeof n === "number"))];
  return new Map(want.length ? (await prisma.user.findMany({ where: { id: { in: want } }, select: { id: true, name: true } })).map(u => [u.id, u.name]) : []);
}

/** A job this person may see, with its company. */
async function myJob(me: RecMe, jobId: number) {
  const companies = await myCompanies(me);
  const job = Number.isInteger(jobId) ? await prisma.recJob.findUnique({ where: { id: jobId }, select: { id: true, title: true, companyId: true, stagesOff: true, status: true, numberToHire: true, closingDate: true } }) : null;
  const company = job ? companies.find(c => c.id === job.companyId) : null;
  return job && company ? { job, company } : null;
}

/** Applicants on one job by id, all belonging to it (anything else is ignored). */
async function applicantsOn(jobId: number, ids: unknown) {
  const list = Array.isArray(ids) ? ids.map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 500) : [];
  return list.length ? prisma.recApplicant.findMany({ where: { jobId, id: { in: list } }, select: { id: true, name: true, email: true, stage: true, status: true } }) : [];
}

// ── The board ─────────────────────────────────────────────────────────────────────────────────

export async function getBoard(me: RecMe, jobId: number) {
  const found = await myJob(me, jobId);
  if (!found) return null;
  const { job, company } = found;
  const apps = await prisma.recApplicant.findMany({
    where: { jobId }, orderBy: [{ stageAt: "desc" }],
    select: { id: true, name: true, email: true, source: true, stage: true, status: true, consent: true, createdAt: true, stageAt: true, disqualifyReason: true, files: { where: { kind: "cv" }, select: { id: true }, take: 1 } },
  });
  const templates = await prisma.recEmailTemplate.findMany({ where: { OR: [{ companyId: null }, { companyId: company.id }] }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, kind: true, name: true, subject: true, body: true } });
  return {
    job: { id: job.id, title: job.title, code: company.code, company: company.name, status: job.status, numberToHire: job.numberToHire, closingDate: iso(job.closingDate) },
    stages: jobStages(job.stagesOff),
    applicants: apps.map(a => ({
      id: a.id, name: a.name, email: a.email, source: sourceLabel(a.source), stage: a.stage, status: a.status, consent: a.consent,
      at: a.createdAt.toISOString(), stageAt: a.stageAt.toISOString(), reason: a.disqualifyReason, cvId: a.files[0]?.id ?? null,
    })),
    templates, reasons: DISQUALIFY_REASONS,
  };
}
export type RecBoard = NonNullable<Awaited<ReturnType<typeof getBoard>>>;

/** Switch stages on or off for a job. A stage with anyone in it stays on; New and Hired are always on. */
export async function setStagesOff(me: RecMe, jobId: number, off: unknown) {
  const found = await myJob(me, jobId);
  if (!found) return err("Not found", 404);
  const want = Array.isArray(off) ? [...new Set(off.filter(isStage))] as StageKey[] : null;
  if (!want) return err("Choose which stages to switch off");
  const inUse = new Set((await prisma.recApplicant.groupBy({ by: ["stage"], where: { jobId, status: "active" } })).map(g => g.stage));
  const problem = stagesOffError(want, inUse);
  if (problem) return err(problem);
  const before = parseStagesOff(found.job.stagesOff);
  const now = parseStagesOff(JSON.stringify(want));
  const offNow = now.filter(s => !before.includes(s)).map(stageLabel), onNow = before.filter(s => !now.includes(s)).map(stageLabel);
  await prisma.recJob.update({ where: { id: jobId }, data: { stagesOff: JSON.stringify(now) } });
  if (offNow.length || onNow.length) {
    await prisma.recJobEvent.create({ data: { jobId, userId: me.userId, text: [offNow.length ? `Switched off: ${offNow.join(", ")}` : "", onNow.length ? `Switched on: ${onNow.join(", ")}` : ""].filter(Boolean).join(". ") } });
  }
  return { ok: true as const };
}

/** Move applicants to a stage (they come back from disqualified if they were). */
export async function moveApplicants(me: RecMe, jobId: number, ids: unknown, to: unknown) {
  const found = await myJob(me, jobId);
  if (!found) return err("Not found", 404);
  if (!isStage(to)) return err("Choose a stage");
  if (!jobStages(found.job.stagesOff).find(s => s.key === to)!.on) return err(`${stageLabel(to)} is switched off for this job`);
  const apps = await applicantsOn(jobId, ids);
  if (!apps.length) return err("Choose who to move");
  const moving = apps.filter(a => a.stage !== to || a.status === "disqualified");
  for (const a of moving) {
    const back = a.status === "disqualified";
    await prisma.$transaction([
      prisma.recApplicant.update({ where: { id: a.id }, data: { stage: to, stageAt: new Date(), ...(back ? { status: "active", disqualifyReason: null, disqualifiedAt: null } : {}) } }),
      prisma.recApplicantEvent.create({ data: { applicantId: a.id, userId: me.userId, kind: back ? "requalified" : "moved", fromStage: a.stage, toStage: to, text: back ? `Brought back from disqualified to ${stageLabel(to)}` : `Moved from ${stageLabel(a.stage)} to ${stageLabel(to)}` } }),
    ]);
  }
  return { ok: true as const, moved: moving.length };
}

type Sent = "sent" | "not_sent";
/** Send one email to an applicant from the recruitment address. Never to .test addresses, nor when email isn't set up. */
async function sendToApplicant(to: string, fromName: string, subject: string, body: string): Promise<Sent> {
  if (!mailConfigured() || /\.test$/i.test(to)) return "not_sent";
  try {
    await sendEmail({ to, from: REC_FROM(), fromName, subject, html: textToHtml(body) });
    return "sent";
  } catch (e) {
    console.error("[recruitment] email failed", (e as Error)?.message ?? e);
    return "not_sent";
  }
}

function emailParts(body: Record<string, unknown>) {
  const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 200) : "";
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 20000) : "";
  return subject && text ? { subject, text } : null;
}

/** Email applicants (each gets their own copy, with their name filled in). */
export async function emailApplicants(me: RecMe, jobId: number, body: Record<string, unknown>) {
  const found = await myJob(me, jobId);
  if (!found) return err("Not found", 404);
  const parts = emailParts(body);
  if (!parts) return err("Write a subject and a message");
  const apps = await applicantsOn(jobId, body.ids);
  if (!apps.length) return err("Choose who to email");
  let sent = 0;
  for (const a of apps) {
    const v = { name: a.name, jobTitle: found.job.title, company: found.company.name };
    const r = await sendToApplicant(a.email, found.company.name, fillTemplate(parts.subject, v), fillTemplate(parts.text, v));
    if (r === "sent") sent++;
    await prisma.recApplicantEvent.create({ data: { applicantId: a.id, userId: me.userId, kind: "emailed", text: `${r === "sent" ? "Emailed" : "Email not sent (email isn't set up for this address)"}: ${fillTemplate(parts.subject, v)}` } });
  }
  return { ok: true as const, sent, notSent: apps.length - sent };
}

/** Disqualify applicants with a reason, sending the chosen email (or none). */
export async function disqualify(me: RecMe, jobId: number, body: Record<string, unknown>) {
  const found = await myJob(me, jobId);
  if (!found) return err("Not found", 404);
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  if (!reason) return err("Choose a reason");
  const apps = (await applicantsOn(jobId, body.ids)).filter(a => a.status !== "disqualified");
  if (!apps.length) return err("Choose who to disqualify");
  const parts = body.email === false || body.email === "none" ? null : emailParts(body);
  if (body.email !== false && body.email !== "none" && !parts) return err("Choose the email to send, or No email");
  let sent = 0;
  for (const a of apps) {
    let line = `Disqualified at ${stageLabel(a.stage)}: ${reason}`;
    if (parts) {
      const v = { name: a.name, jobTitle: found.job.title, company: found.company.name };
      const r = await sendToApplicant(a.email, found.company.name, fillTemplate(parts.subject, v), fillTemplate(parts.text, v));
      if (r === "sent") sent++;
      line += r === "sent" ? `. Emailed: ${fillTemplate(parts.subject, v)}` : ". Email not sent (email isn't set up for this address)";
    } else line += ". No email sent";
    await prisma.$transaction([
      prisma.recApplicant.update({ where: { id: a.id }, data: { status: "disqualified", disqualifyReason: reason, disqualifiedAt: new Date() } }),
      prisma.recApplicantEvent.create({ data: { applicantId: a.id, userId: me.userId, kind: "disqualified", fromStage: a.stage, text: line } }),
    ]);
  }
  return { ok: true as const, disqualified: apps.length, sent };
}

/** Add an applicant by hand (a referral, someone who emailed a CV…), with an optional CV. */
export async function addApplicant(me: RecMe, jobId: number, f: Record<string, unknown>, cv: { name: string; type: string; size: number; buffer: Buffer } | null) {
  const found = await myJob(me, jobId);
  if (!found) return err("Not found", 404);
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(f.name, 120), email = str(f.email, 200).toLowerCase();
  if (!name) return err("Add their name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("Add a proper email address");
  const source = typeof f.source === "string" && f.source in SOURCES && !["psg_site", "tws_site", "sage"].includes(f.source) ? f.source : "hub";
  const consent = f.consent === "any" ? "any" : "job";
  if (cv && (!CV_TYPES.includes(cv.type) || cv.size > MAX_CV_BYTES)) return err("The CV must be a PDF, Word file or photo, up to 10 MB");
  const files = [];
  if (cv) {
    const { key, base64 } = await saveFile("recruitment", cv.name, cv.buffer, cv.type);
    files.push({ kind: "cv", name: cv.name.slice(0, 200), mime: cv.type, size: cv.size, fileKey: key, fileData: base64 });
  }
  const a = await prisma.recApplicant.create({
    data: {
      jobId, name, email, phone: str(f.phone, 40) || null, source, consent, addedById: me.userId,
      deleteAfter: consent === "any" ? new Date(Date.now() + 365 * 86400e3) : null,
      files: { create: files },
      events: { create: { kind: "added", userId: me.userId, toStage: "new", text: `Added by hand (${sourceLabel(source)})` } },
    },
    select: { id: true },
  });
  return { ok: true as const, id: a.id };
}

// ── All applicants, across jobs ───────────────────────────────────────────────────────────────

export async function listApplicants(me: RecMe, f: ApplicantFilters, take = 500) {
  const companies = await myCompanies(me);
  const where = {
    job: { companyId: { in: companies.map(c => c.id) } },
    ...(f.job ? { jobId: f.job } : {}), ...(f.stage ? { stage: f.stage } : {}), ...(f.source ? { source: f.source } : {}),
    ...(f.status ? { status: f.status } : {}), ...(f.consent ? { consent: f.consent } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    ...(f.q ? { OR: [{ name: { contains: f.q } }, { email: { contains: f.q.toLowerCase() } }] } : {}),
  };
  const [rows, total, jobs] = await Promise.all([
    prisma.recApplicant.findMany({ where, orderBy: { createdAt: "desc" }, take, select: { id: true, name: true, email: true, phone: true, source: true, stage: true, status: true, consent: true, createdAt: true, stageAt: true, disqualifyReason: true, job: { select: { id: true, title: true, companyId: true } } } }),
    prisma.recApplicant.count({ where }),
    prisma.recJob.findMany({ where: { companyId: { in: companies.map(c => c.id) } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], select: { id: true, title: true, status: true } }),
  ]);
  const code = new Map(companies.map(c => [c.id, c.code]));
  return {
    total, shown: rows.length, jobs,
    rows: rows.map(a => ({
      id: a.id, name: a.name, email: a.email, phone: a.phone, source: sourceLabel(a.source), stage: stageLabel(a.stage), status: STATUS_LABEL[a.status] ?? a.status,
      consent: a.consent === "any" ? "Any job (12 months)" : "This job only", at: a.createdAt.toISOString(), stageAt: a.stageAt.toISOString(), reason: a.disqualifyReason,
      jobId: a.job.id, job: a.job.title, code: code.get(a.job.companyId) ?? "",
    })),
  };
}
export type RecApplicantList = Awaited<ReturnType<typeof listApplicants>>;

export async function applicantsCsv(me: RecMe, f: ApplicantFilters) {
  const { rows } = await listApplicants(me, f, 5000);
  const head = ["Name", "Email", "Phone", "Job", "Company", "Stage", "Status", "Disqualified because", "Source", "Keep details", "Applied", "At this stage since"];
  const day = (s: string) => s.slice(0, 10);
  return [head, ...rows.map(r => [r.name, r.email, r.phone, r.job, r.code, r.stage, r.status, r.reason, r.source, r.consent, day(r.at), day(r.stageAt)])]
    .map(line => line.map(csvCell).join(",")).join("\r\n");
}

// ── Email templates ───────────────────────────────────────────────────────────────────────────

export async function saveEmailTemplate(me: RecMe, id: number | null, body: Record<string, unknown>) {
  if (me.role !== "admin") return err("Only admins can change the email templates", 403);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const parts = emailParts(body);
  if (!name || !parts) return err("Give it a name, a subject and a message");
  const kind = body.kind === "disqualify" ? "disqualify" : "general";
  const companyId = Number(body.companyId) > 0 ? Number(body.companyId) : null;
  if (companyId && !(await prisma.recCompany.findUnique({ where: { id: companyId } }))) return err("Choose a company");
  const data = { name, kind, companyId, subject: parts.subject, body: parts.text };
  if (id) {
    if (!(await prisma.recEmailTemplate.findUnique({ where: { id } }))) return err("Not found", 404);
    await prisma.recEmailTemplate.update({ where: { id }, data });
    return { ok: true as const, id };
  }
  return { ok: true as const, id: (await prisma.recEmailTemplate.create({ data, select: { id: true } })).id };
}

export async function deleteEmailTemplate(me: RecMe, id: number) {
  if (me.role !== "admin") return err("Only admins can change the email templates", 403);
  await prisma.recEmailTemplate.deleteMany({ where: { id } });
  return { ok: true as const };
}

export async function emailTemplates(me: RecMe) {
  const companies = await myCompanies(me);
  return prisma.recEmailTemplate.findMany({ where: { OR: [{ companyId: null }, { companyId: { in: companies.map(c => c.id) } }] }, orderBy: [{ kind: "asc" }, { name: "asc" }] });
}

/** One applicant's log, newest first (for the board's side panel; stage 4 adds the full record). */
export async function applicantLog(me: RecMe, id: number) {
  const a = await prisma.recApplicant.findUnique({ where: { id }, select: { jobId: true, events: { orderBy: { at: "desc" }, take: 100 } } });
  if (!a || !(await myJob(me, a.jobId))) return null;
  const who = await namesOf(a.events.map(e => e.userId));
  return a.events.map(e => ({ at: e.at.toISOString(), who: e.userId ? who.get(e.userId) ?? null : null, kind: e.kind, text: e.text }));
}
