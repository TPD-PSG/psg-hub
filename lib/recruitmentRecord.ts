// Recruitment stage 4 (build plan, 10 Dec 2026): one applicant's record (CV in the page, documents,
// experience, comments, tasks, log), interviews booked from the interviewers' Hub calendars with a
// booking link for the applicant, scorecards scored on your own before you see anyone else's, and the
// job's hiring team, stage actions, task brief and scorecard headings. Hub staff who can see the job.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { notify } from "@/lib/clientPortal";
import { busyFor } from "@/lib/meetingPolls";
import type { BusyItem } from "@/lib/meetingPollsCore";
import {
  CV_TYPES, DEFAULT_STAGES, LENGTHS, MAX_CV_BYTES, RECOMMEND, STATUS_LABEL, WHERE_KINDS, WORK_TYPES, checkScorecard, checkSlots, interviewIcs, isStage,
  jobStages, parseCriteria, parseExperience, parseIds, parseStageActions, slotLine, sourceLabel, stageLabel, visibleScorecards,
} from "@/lib/recruitmentCore";
import { hiringTeam, sendToApplicant } from "@/lib/recruitmentMail";
import { myCompanies, type RecMe } from "@/lib/recruitment";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
type Err = { error: string; status: number };
const err = (error: string, status = 400): Err => ({ error, status });
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

async function nameMap(ids: (number | null | undefined)[]) {
  const want = [...new Set(ids.filter((n): n is number => typeof n === "number"))];
  return new Map(want.length ? (await prisma.user.findMany({ where: { id: { in: want } }, select: { id: true, name: true } })).map(u => [u.id, u.name]) : []);
}
const staffUsers = () => prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } });

/** An applicant this person may see, with their job and company. */
async function myApplicant(me: RecMe, id: number) {
  if (!Number.isInteger(id)) return null;
  const a = await prisma.recApplicant.findUnique({ where: { id }, select: { id: true, name: true, email: true, stage: true, status: true, jobId: true, job: { select: { id: true, title: true, companyId: true, hiringManagerId: true, teamIds: true, scoreCriteria: true, stagesOff: true, company: { select: { name: true } } } } } });
  if (!a || !(await myCompanies(me)).some(c => c.id === a.job.companyId)) return null;
  return a;
}
const log = (applicantId: number, userId: number | null, kind: string, text: string) => prisma.recApplicantEvent.create({ data: { applicantId, userId, kind, text } });

// ── The record ────────────────────────────────────────────────────────────────────────────────

export async function getApplicant(me: RecMe, id: number) {
  const base = await myApplicant(me, id);
  if (!base) return null;
  const a = await prisma.recApplicant.findUnique({
    where: { id },
    include: {
      files: { select: { id: true, kind: true, name: true, mime: true, size: true }, orderBy: { id: "asc" } },
      events: { orderBy: { at: "desc" }, take: 200 },
      comments: { orderBy: { at: "desc" } },
      tasks: { orderBy: [{ doneAt: "asc" }, { dueAt: "asc" }, { id: "asc" }] },
      interviews: { orderBy: { createdAt: "desc" }, include: { slots: { orderBy: { startAt: "asc" } } } },
      scorecards: true,
    },
  });
  if (!a) return null;
  const job = base.job;
  const criteria = parseCriteria(job.scoreCriteria);
  const [users, templates] = await Promise.all([
    staffUsers(),
    prisma.recEmailTemplate.findMany({ where: { kind: "general", OR: [{ companyId: null }, { companyId: job.companyId }] }, orderBy: { name: "asc" }, select: { id: true, name: true, subject: true, body: true } }),
  ]);
  const who = new Map(users.map(u => [u.id, u.name]));
  const extra = await nameMap([...a.events.map(e => e.userId), ...a.comments.map(c => c.userId), ...a.scorecards.map(s => s.userId)].filter(x => x != null && !who.has(x)));
  const nm = (id: number | null | undefined) => (id ? who.get(id) ?? extra.get(id) ?? `User ${id}` : null);
  // Scorecards per stage: yours, and everyone else's only once you've sent yours
  const stagesScored = [...new Set(a.scorecards.map(s => s.stage))];
  const scores = stagesScored.map(stage => {
    const v = visibleScorecards(a.scorecards.filter(s => s.stage === stage), me.userId);
    const show = (s: (typeof a.scorecards)[number]) => ({ id: s.id, who: nm(s.userId), mine: s.userId === me.userId, ratings: JSON.parse(s.ratings) as { c: string; s: number }[], overall: s.overall, recommend: s.recommend, note: s.note, at: s.at.toISOString() });
    return { stage, label: stageLabel(stage), count: v.count, mine: v.mine ? show(v.mine) : null, others: v.others ? v.others.map(show) : null };
  });
  let answers: { q: string; a: string }[] = [];
  try { answers = JSON.parse(a.answers ?? "[]"); } catch { answers = []; }
  return {
    id: a.id, name: a.name, email: a.email, phone: a.phone, address: a.address, portfolio: a.portfolio, answers,
    source: sourceLabel(a.source), consent: a.consent, consentAt: a.consentAt.toISOString(), deleteAfter: iso(a.deleteAfter),
    stage: a.stage, stageLabel: stageLabel(a.stage), status: a.status, statusLabel: STATUS_LABEL[a.status] ?? a.status, reason: a.disqualifyReason,
    at: a.createdAt.toISOString(), stageAt: a.stageAt.toISOString(), experience: parseExperience(a.experience),
    job: { id: job.id, title: job.title, company: job.company.name, stages: jobStages(job.stagesOff).filter(s => s.on), criteria, team: hiringTeam(job).map(id => ({ id, name: nm(id) })) },
    files: a.files,
    comments: a.comments.map(c => ({ id: c.id, who: nm(c.userId), mine: c.userId === me.userId, text: c.text, at: c.at.toISOString() })),
    tasks: a.tasks.map(t => ({ id: t.id, title: t.title, dueAt: iso(t.dueAt), assignee: nm(t.assigneeId), assigneeId: t.assigneeId, done: !!t.doneAt })),
    interviews: a.interviews.map(i => ({
      id: i.id, stage: stageLabel(i.stage), title: i.title, lengthMins: i.lengthMins, where: WHERE_KINDS[i.whereKind as keyof typeof WHERE_KINDS] ?? i.whereKind, whereText: i.whereText, onlineUrl: i.onlineUrl,
      interviewers: parseIds(i.interviewerIds).map(nm), status: i.status, startAt: iso(i.startAt), line: i.startAt ? slotLine(i.startAt, i.lengthMins) : null,
      slots: i.slots.map(s => slotLine(s.startAt, i.lengthMins)), code: i.code,
    })),
    scores, myStageScored: a.scorecards.some(s => s.userId === me.userId && s.stage === a.stage),
    log: a.events.map(e => ({ at: e.at.toISOString(), who: nm(e.userId), kind: e.kind, text: e.text })),
    templates, users, recommend: RECOMMEND, whereKinds: WHERE_KINDS, lengths: LENGTHS,
  };
}
export type RecApplicantFull = NonNullable<Awaited<ReturnType<typeof getApplicant>>>;

/** Change contact details or experience. */
export async function updateApplicant(me: RecMe, id: number, b: Record<string, unknown>) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  const data: Record<string, unknown> = {};
  const changed: string[] = [];
  if ("phone" in b) { data.phone = str(b.phone, 40) || null; changed.push("phone"); }
  if ("address" in b) { data.address = str(b.address, 400) || null; changed.push("address"); }
  if ("experience" in b) { data.experience = JSON.stringify(parseExperience(b.experience)); changed.push("experience"); }
  if (!changed.length) return err("Nothing to change");
  await prisma.recApplicant.update({ where: { id }, data });
  await log(id, me.userId, "edited", `Changed their ${changed.join(", ")}`);
  return { ok: true as const };
}

export async function addComment(me: RecMe, id: number, text: unknown) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  const t = str(text, 4000);
  if (!t) return err("Write a comment");
  await prisma.recComment.create({ data: { applicantId: id, userId: me.userId, text: t } });
  return { ok: true as const };
}

export async function deleteComment(me: RecMe, id: number, commentId: number) {
  const a = await myApplicant(me, id);
  const c = a ? await prisma.recComment.findFirst({ where: { id: commentId, applicantId: id } }) : null;
  if (!c) return err("Not found", 404);
  if (c.userId !== me.userId && me.role !== "admin") return err("You can only delete your own comments", 403);
  await prisma.recComment.delete({ where: { id: commentId } });
  return { ok: true as const };
}

export async function addTask(me: RecMe, id: number, b: Record<string, unknown>) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  const title = str(b.title, 200);
  if (!title) return err("Say what needs doing");
  const due = typeof b.dueAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.dueAt) ? new Date(`${b.dueAt}T12:00:00Z`) : null;
  const assigneeId = Number(b.assigneeId) > 0 ? Number(b.assigneeId) : null;
  if (assigneeId && !(await prisma.user.findFirst({ where: { id: assigneeId, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return err("Choose a member of staff");
  await prisma.recTask.create({ data: { applicantId: id, title, dueAt: due, assigneeId, createdById: me.userId } });
  if (assigneeId && assigneeId !== me.userId) await notify([assigneeId], { kind: "rec_team", title: `A recruitment task for you: ${title} (${a.name}, ${a.job.title})`, body: null, link: `/recruitment/applicants/${id}` }).catch(() => null);
  return { ok: true as const };
}

export async function updateTask(me: RecMe, id: number, taskId: number, b: Record<string, unknown>) {
  const a = await myApplicant(me, id);
  const t = a ? await prisma.recTask.findFirst({ where: { id: taskId, applicantId: id } }) : null;
  if (!t) return err("Not found", 404);
  if (b.delete === true) { await prisma.recTask.delete({ where: { id: taskId } }); return { ok: true as const }; }
  await prisma.recTask.update({ where: { id: taskId }, data: { doneAt: b.done === true ? new Date() : null } });
  return { ok: true as const };
}

/** Add a document (a certificate, photos of work, the signed form…). */
export async function addDocument(me: RecMe, id: number, kind: string, f: { name: string; type: string; size: number; buffer: Buffer }) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  const k = kind === "cv" || kind === "work" ? kind : "other";
  const types = k === "cv" ? CV_TYPES : [...new Set([...CV_TYPES, ...WORK_TYPES])];
  if (!types.includes(f.type)) return err("Add a PDF, Word file or photo");
  if (f.size > MAX_CV_BYTES) return err("Files can be up to 10 MB");
  const { key, base64 } = await saveFile("recruitment", f.name, f.buffer, f.type);
  await prisma.recApplicantFile.create({ data: { applicantId: id, kind: k, name: f.name.slice(0, 200), mime: f.type, size: f.size, fileKey: key, fileData: base64 } });
  await log(id, me.userId, "document", `Added ${k === "cv" ? "a CV" : "a document"}: ${f.name.slice(0, 200)}`);
  return { ok: true as const };
}

export async function deleteDocument(me: RecMe, id: number, fileId: number) {
  const a = await myApplicant(me, id);
  const f = a ? await prisma.recApplicantFile.findFirst({ where: { id: fileId, applicantId: id } }) : null;
  if (!f) return err("Not found", 404);
  await prisma.recApplicantFile.delete({ where: { id: fileId } });
  await log(id, me.userId, "document", `Removed ${f.name}`);
  return { ok: true as const };
}

/** Message the hiring team about an applicant (in the Hub, and by email for those who get them). */
export async function messageTeam(me: RecMe, id: number, text: unknown) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  const t = str(text, 1000);
  if (!t) return err("Write a message");
  const team = hiringTeam(a.job, me.userId);
  if (!team.length) return err("This job has no one else in its hiring team. Add them on the job's board, under Hiring team.");
  await notify(team, { kind: "rec_team", title: `${a.name} (${a.job.title}): ${t}`, body: null, link: `/recruitment/applicants/${id}` });
  await log(id, me.userId, "team", `Messaged the hiring team: ${t}`);
  return { ok: true as const, told: team.length };
}

// ── Scorecards ────────────────────────────────────────────────────────────────────────────────

export async function saveScorecard(me: RecMe, id: number, b: Record<string, unknown>) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  const stage = isStage(b.stage) ? b.stage : a.stage;
  const checked = checkScorecard(parseCriteria(a.job.scoreCriteria), b);
  if ("error" in checked) return err(checked.error);
  const c = checked.ok;
  const data = { ratings: JSON.stringify(c.ratings), overall: c.overall, recommend: c.recommend, note: c.note, at: new Date() };
  const had = await prisma.recScorecard.findUnique({ where: { applicantId_stage_userId: { applicantId: id, stage, userId: me.userId } } });
  await prisma.recScorecard.upsert({ where: { applicantId_stage_userId: { applicantId: id, stage, userId: me.userId } }, create: { applicantId: id, stage, userId: me.userId, ...data }, update: data });
  await log(id, me.userId, "scored", `${had ? "Changed their" : "Added a"} scorecard for ${stageLabel(stage)}: ${c.overall} out of 5, ${RECOMMEND[c.recommend as keyof typeof RECOMMEND]}`);
  return { ok: true as const };
}

// ── Interviews ────────────────────────────────────────────────────────────────────────────────

/** The interviewers' busy times from the Hub calendar (leave, shows, meetings) and their interviews. */
export async function interviewerBusy(me: RecMe, ids: number[], from: Date, to: Date): Promise<BusyItem[]> {
  const people = [...new Set(ids)].slice(0, 20);
  const items = await busyFor(people, from, to, undefined, { userId: me.userId, role: me.role } as Parameters<typeof busyFor>[4]);
  const names = await nameMap(people);
  const booked = await prisma.recInterview.findMany({ where: { status: "booked", startAt: { lt: to, gte: new Date(from.getTime() - 8 * 3600e3) } }, select: { startAt: true, lengthMins: true, interviewerIds: true } });
  for (const i of booked) {
    const s = i.startAt!, e = new Date(s.getTime() + i.lengthMins * 60_000);
    if (e <= from) continue;
    for (const uid of parseIds(i.interviewerIds).filter(u => people.includes(u))) items.push({ userId: uid, name: names.get(uid) ?? "", start: s.toISOString(), end: e.toISOString(), what: "Interview" });
  }
  return items;
}

const whereLine = (i: { whereKind: string; whereText: string | null; onlineUrl: string | null }) =>
  i.whereKind === "in_person" ? i.whereText || "In person" : i.whereKind === "phone" ? `Phone call${i.whereText ? ` (${i.whereText})` : ""}` : `${WHERE_KINDS[i.whereKind as keyof typeof WHERE_KINDS]}${i.onlineUrl ? `: ${i.onlineUrl}` : " (we'll send the link)"}`;

/** Email the applicant their booked time with a calendar file, and tell the interviewers. */
async function confirmBooked(interviewId: number, byUserId: number | null) {
  const i = await prisma.recInterview.findUnique({ where: { id: interviewId }, include: { applicant: { select: { id: true, name: true, email: true, job: { select: { title: true, company: { select: { name: true } } } } } } } });
  if (!i?.startAt) return;
  const company = i.applicant.job.company.name;
  const when = slotLine(i.startAt, i.lengthMins);
  const ics = interviewIcs({ id: i.id, seq: i.seq, title: `${i.title}: ${company}`, start: i.startAt, lengthMins: i.lengthMins, location: whereLine(i), description: `${i.title} for the ${i.applicant.job.title} job at ${company}.` });
  const r = await sendToApplicant(i.applicant.email, company, `Your ${i.title.toLowerCase()}: ${when}`,
    `Hello ${i.applicant.name.split(/\s+/)[0]},\n\nYour ${i.title.toLowerCase()} for the ${i.applicant.job.title} job is booked for ${when} (UK time).\n\nWhere: ${whereLine(i)}\n\nThe attached file adds it to your calendar. If you can't make it, reply to this email.\n\n${company}`,
    [{ name: "interview.ics", contentType: "text/calendar", base64: Buffer.from(ics).toString("base64") }]);
  await log(i.applicant.id, byUserId, "interview", `${i.title} booked for ${when}${byUserId ? "" : " (they chose the time)"}. ${r === "sent" ? "Emailed them the details" : "Email not sent (email isn't set up for this address)"}`);
  const ids = parseIds(i.interviewerIds).filter(u => u !== byUserId);
  if (ids.length) await notify(ids, { kind: "rec_team", title: `${i.title} with ${i.applicant.name} (${i.applicant.job.title}): ${when}`, body: whereLine(i), link: `/recruitment/applicants/${i.applicant.id}` }).catch(() => null);
}

/** Book an interview for one time, or offer times for the applicant to pick on their booking link. */
export async function createInterview(me: RecMe, id: number, b: Record<string, unknown>) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  if (a.status === "disqualified") return err("Bring them back before booking an interview");
  const title = str(b.title, 120) || "Interview";
  const lengthMins = LENGTHS.includes(Number(b.lengthMins)) ? Number(b.lengthMins) : 60;
  const whereKind = typeof b.whereKind === "string" && b.whereKind in WHERE_KINDS ? b.whereKind : "in_person";
  const stage = isStage(b.stage) ? b.stage : a.stage;
  const interviewers = Array.isArray(b.interviewerIds) ? [...new Set(b.interviewerIds.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 10) : [];
  if (!interviewers.length) return err("Choose who's interviewing");
  if ((await prisma.user.count({ where: { id: { in: interviewers }, role: { in: ["admin", "member"] }, deactivatedAt: null } })) !== interviewers.length) return err("Interviewers must be Hub staff");
  const slots = checkSlots(b.times);
  if ("error" in slots) return err(slots.error);
  const bookNow = b.mode === "book";
  if (bookNow && slots.ok.length !== 1) return err("Choose one time to book, or send a booking link with several");
  const i = await prisma.recInterview.create({
    data: {
      applicantId: id, stage, title, lengthMins, whereKind, whereText: str(b.whereText, 300) || null, onlineUrl: /^https:\/\//.test(str(b.onlineUrl, 500)) ? str(b.onlineUrl, 500) : null,
      interviewerIds: JSON.stringify(interviewers), status: bookNow ? "booked" : "offered", startAt: bookNow ? slots.ok[0] : null,
      code: crypto.randomBytes(18).toString("base64url"), createdById: me.userId,
      slots: { create: slots.ok.map(startAt => ({ startAt })) },
    },
  });
  if (bookNow) {
    await confirmBooked(i.id, me.userId);
    return { ok: true as const, id: i.id, booked: true };
  }
  const link = `${process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "https://hub.production-solutions.group"}/interview/${i.code}`.replace(/([^:])\/\//, "$1/");
  const company = a.job.company.name;
  const r = await sendToApplicant(a.email, company, `Choose a time for your ${title.toLowerCase()}: ${a.job.title}`,
    `Hello ${a.name.split(/\s+/)[0]},\n\nWe'd like to invite you to ${title === "Interview" ? "an interview" : `a ${title.toLowerCase()}`} for the ${a.job.title} job at ${company}.\n\nPlease choose the time that suits you here:\n${link}\n\n${company}`);
  await log(id, me.userId, "interview", `${title}: ${slots.ok.length} times offered. ${r === "sent" ? "Emailed them the booking link" : "Booking link not emailed (email isn't set up for this address): send them the link from the interview"}`);
  return { ok: true as const, id: i.id, booked: false, link };
}

export async function cancelInterview(me: RecMe, id: number, interviewId: number) {
  const a = await myApplicant(me, id);
  const i = a ? await prisma.recInterview.findFirst({ where: { id: interviewId, applicantId: id } }) : null;
  if (!i || !a) return err("Not found", 404);
  if (i.status === "cancelled") return err("It's already cancelled");
  await prisma.recInterview.update({ where: { id: interviewId }, data: { status: "cancelled", seq: { increment: 1 } } });
  if (i.status === "booked" && i.startAt) {
    const company = a.job.company.name;
    const ics = interviewIcs({ id: i.id, seq: i.seq + 1, title: `${i.title}: ${company}`, start: i.startAt, lengthMins: i.lengthMins, location: null, description: "Cancelled", cancel: true });
    await sendToApplicant(a.email, company, `Cancelled: your ${i.title.toLowerCase()} on ${slotLine(i.startAt, i.lengthMins)}`, `Hello ${a.name.split(/\s+/)[0]},\n\nWe've had to cancel your ${i.title.toLowerCase()} on ${slotLine(i.startAt, i.lengthMins)}. We'll be in touch about what happens next.\n\n${company}`,
      [{ name: "cancelled.ics", contentType: "text/calendar", base64: Buffer.from(ics).toString("base64") }]);
    const ids = parseIds(i.interviewerIds).filter(u => u !== me.userId);
    if (ids.length) await notify(ids, { kind: "rec_team", title: `Cancelled: ${i.title} with ${a.name} on ${slotLine(i.startAt, i.lengthMins)}`, body: null, link: `/recruitment/applicants/${id}` }).catch(() => null);
  }
  await log(id, me.userId, "interview", `${i.title} cancelled`);
  return { ok: true as const };
}

/** The applicant's booking link: the times still free, or the time they booked. No sign-in. */
export async function publicInterview(code: string) {
  const i = code && code.length < 80 ? await prisma.recInterview.findUnique({ where: { code }, include: { slots: { orderBy: { startAt: "asc" } }, applicant: { select: { name: true, status: true, job: { select: { title: true, company: { select: { name: true, code: true } } } } } } } }) : null;
  if (!i || i.applicant.status === "disqualified") return null;
  const now = Date.now();
  return {
    title: i.title, job: i.applicant.job.title, company: i.applicant.job.company.name, code: i.applicant.job.company.code, firstName: i.applicant.name.split(/\s+/)[0],
    status: i.status, lengthMins: i.lengthMins, where: whereLine(i), booked: i.startAt ? slotLine(i.startAt, i.lengthMins) : null,
    slots: i.status === "offered" ? i.slots.filter(s => s.startAt.getTime() > now).map(s => ({ id: s.id, line: slotLine(s.startAt, i.lengthMins) })) : [],
  };
}

export async function bookInterview(code: string, slotId: number) {
  const i = code && code.length < 80 ? await prisma.recInterview.findUnique({ where: { code }, include: { slots: true, applicant: { select: { status: true } } } }) : null;
  if (!i || i.applicant.status === "disqualified") return err("This booking link isn't working any more. Please reply to our email.", 404);
  if (i.status !== "offered") return err(i.status === "booked" ? "This is already booked" : "This interview has been cancelled", 409);
  const slot = i.slots.find(s => s.id === slotId);
  if (!slot || slot.startAt.getTime() <= Date.now()) return err("Choose one of the times shown");
  // Only the first pick counts, even if two tabs send at once
  const done = await prisma.recInterview.updateMany({ where: { id: i.id, status: "offered" }, data: { status: "booked", startAt: slot.startAt, seq: { increment: 1 } } });
  if (!done.count) return err("This is already booked", 409);
  await confirmBooked(i.id, null);
  return { ok: true as const };
}

// ── The job's hiring team, stage actions, task brief and scorecard headings ───────────────────

export async function jobSetup(me: RecMe, jobId: number) {
  const companies = await myCompanies(me);
  const j = await prisma.recJob.findUnique({ where: { id: jobId }, select: { id: true, companyId: true, hiringManagerId: true, teamIds: true, stageActions: true, taskBrief: true, scoreCriteria: true, stagesOff: true } });
  if (!j || !companies.some(c => c.id === j.companyId)) return null;
  const [users, templates] = await Promise.all([staffUsers(), prisma.recEmailTemplate.findMany({ where: { OR: [{ companyId: null }, { companyId: j.companyId }] }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } })]);
  return {
    hiringManagerId: j.hiringManagerId, teamIds: parseIds(j.teamIds), actions: parseStageActions(j.stageActions), taskBrief: j.taskBrief ?? "", criteria: parseCriteria(j.scoreCriteria),
    stages: jobStages(j.stagesOff), users, templates,
  };
}
export type RecJobSetup = NonNullable<Awaited<ReturnType<typeof jobSetup>>>;

export async function saveJobSetup(me: RecMe, jobId: number, b: Record<string, unknown>) {
  const companies = await myCompanies(me);
  const j = await prisma.recJob.findUnique({ where: { id: jobId }, select: { companyId: true } });
  if (!j || !companies.some(c => c.id === j.companyId)) return err("Not found", 404);
  const data: Record<string, unknown> = {};
  if ("teamIds" in b) {
    const ids = Array.isArray(b.teamIds) ? [...new Set(b.teamIds.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 20) : [];
    if (ids.length && (await prisma.user.count({ where: { id: { in: ids }, role: { in: ["admin", "member"] } } })) !== ids.length) return err("The hiring team must be Hub staff");
    data.teamIds = JSON.stringify(ids);
  }
  if ("actions" in b) {
    // Every stage is stored, so switching everything off doesn't bring the starting set back
    const given = b.actions && typeof b.actions === "object" ? (b.actions as Record<string, Record<string, unknown>>) : {};
    const out: Record<string, unknown> = {};
    for (const s of DEFAULT_STAGES) {
      const v = given[s.key] ?? {};
      const t = Number(v.emailTemplateId);
      out[s.key] = { emailTemplateId: Number.isInteger(t) && t > 0 ? t : null, emailTeam: v.emailTeam === true, scorecard: v.scorecard === true };
    }
    data.stageActions = JSON.stringify(out);
  }
  if ("taskBrief" in b) data.taskBrief = str(b.taskBrief, 10000) || null;
  if ("criteria" in b) {
    const list = Array.isArray(b.criteria) ? b.criteria.filter((x): x is string => typeof x === "string").map(x => x.trim().slice(0, 80)).filter(Boolean).slice(0, 10) : [];
    data.scoreCriteria = list.length ? JSON.stringify(list) : null;
  }
  if (!Object.keys(data).length) return err("Nothing to change");
  await prisma.recJob.update({ where: { id: jobId }, data });
  return { ok: true as const };
}

/** Booked interviews for the Hub calendar: the interviewer's own. */
export async function calendarInterviews(userId: number) {
  const list = await prisma.recInterview.findMany({ where: { status: "booked", startAt: { gte: new Date(Date.now() - 90 * 86400e3) } }, select: { id: true, title: true, startAt: true, lengthMins: true, whereKind: true, whereText: true, onlineUrl: true, interviewerIds: true, applicant: { select: { id: true, name: true, job: { select: { title: true } } } } } });
  return list.filter(i => parseIds(i.interviewerIds).includes(userId)).map(i => ({ ...i, where: whereLine(i) }));
}
