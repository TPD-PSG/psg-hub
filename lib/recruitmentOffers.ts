// Recruitment stage 5 (build plan, 10 Dec 2026): offers and onboarding.
// An offer is written from the company's letter and contract templates, approved by one of the
// company's named approvers (a director), then sent: the person reads it on their own link and signs
// (typed name and a drawn signature) or declines. Signing starts onboarding: right to work (checked
// before they start), two references asked for by email, the new starter form (bank, NI, address,
// emergency contact) with the company's policies to read and sign, kit and PPE, and induction.
// On the start date they become a Hub staff login with a staff file, and Finance is told their payroll
// details are ready to add to Sage. Bank and NI numbers are sealed; only Finance opens them, logged.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { loadFile, saveFile } from "@/lib/storage";
import { notify } from "@/lib/clientPortal";
import { mailConfigured } from "@/lib/mail";
import { newInviteToken, inviteExpiry, sendInviteEmail } from "@/lib/invites";
import { canAccess, parsePerms } from "@/lib/permissions";
import { seal, unseal } from "@/lib/privateSeal";
import { londonToday } from "@/lib/today";
import {
  AUTO_ITEMS, CV_TYPES, LIVE_OFFER, MAX_CV_BYTES, OFFER_STATUS, ONBOARD_ITEMS, WORK_TYPES, canApprove, checkOffer, checkStarterForm, isOnboardKey,
  longUkDate, parseIds, parseItems, stageLabel, type OnboardKey, type StarterForm,
} from "@/lib/recruitmentCore";
import { hiringTeam, sendToApplicant } from "@/lib/recruitmentMail";
import { textPdf } from "@/lib/recruitmentPdf";
import { myCompanies, type RecMe } from "@/lib/recruitment";

type Err = { error: string; status: number };
const err = (error: string, status = 400): Err => ({ error, status });
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const code = () => crypto.randomBytes(18).toString("base64url");
const ukDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
export const hubUrl = (path: string) => `${(process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "https://hub.production-solutions.group").replace(/\/+$/, "")}${path}`;
const log = (applicantId: number, userId: number | null, kind: string, text: string) => prisma.recApplicantEvent.create({ data: { applicantId, userId, kind, text } });

const APPLICANT = {
  id: true, name: true, email: true, stage: true, status: true, jobId: true,
  job: { select: { id: true, title: true, salary: true, hours: true, location: true, employmentType: true, companyId: true, hiringManagerId: true, teamIds: true, numberToHire: true, status: true, company: { select: { id: true, code: true, name: true, entityId: true, approverIds: true } } } },
} as const;

async function myApplicant(me: RecMe, id: number) {
  if (!Number.isInteger(id)) return null;
  const a = await prisma.recApplicant.findUnique({ where: { id }, select: APPLICANT });
  if (!a || !(await myCompanies(me)).some(c => c.id === a.job.companyId)) return null;
  return a;
}

async function moveTo(a: { id: number; stage: string }, stage: string, userId: number | null) {
  if (a.stage === stage) return;
  await prisma.recApplicant.update({ where: { id: a.id }, data: { stage, stageAt: new Date() } });
  await prisma.recApplicantEvent.create({ data: { applicantId: a.id, userId, kind: "moved", fromStage: a.stage, toStage: stage, text: `Moved from ${stageLabel(a.stage)} to ${stageLabel(stage)}` } });
}

async function approverIdsFor(c: { approverIds: string | null }) {
  const named = parseIds(c.approverIds);
  return named.length ? named : (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
}

// ── The offer panel on an applicant's record ─────────────────────────────────────────────────

export async function offerPanel(me: RecMe, id: number) {
  const a = await myApplicant(me, id);
  if (!a) return null;
  const [offers, templates, ob, refs] = await Promise.all([
    prisma.recOffer.findMany({ where: { applicantId: id }, orderBy: { id: "desc" } }),
    prisma.recDocTemplate.findMany({ where: { companyId: a.job.companyId }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, kind: true, name: true, body: true } }),
    prisma.recOnboarding.findUnique({ where: { applicantId: id } }),
    prisma.recReference.findMany({ where: { applicantId: id }, orderBy: { id: "asc" } }),
  ]);
  const ids = [...offers.flatMap(o => [o.createdById, o.askedById, o.decidedById]), ob?.financeDoneById];
  const people = new Map((await prisma.user.findMany({ where: { id: { in: ids.filter((x): x is number => typeof x === "number") } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  const approvers = parseIds(a.job.company.approverIds);
  const files = await prisma.recApplicantFile.findMany({ where: { applicantId: id, kind: "right_to_work" }, select: { id: true, name: true, createdAt: true } });
  const items = parseItems(ob?.items);
  const policies = await prisma.recPolicy.count({ where: { companyId: a.job.companyId, active: true } });
  const vars = { name: a.name, jobTitle: a.job.title, company: a.job.company.name, salary: a.job.salary ?? "", hours: a.job.hours, location: a.job.location, employmentType: a.job.employmentType };
  return {
    applicantId: id, name: a.name, company: a.job.company.name, today: londonToday(),
    canApprove: canApprove(me, approvers), approverNames: approvers.length ? (await prisma.user.findMany({ where: { id: { in: approvers } }, select: { name: true } })).map(u => u.name) : ["an admin"],
    defaults: vars,
    templates,
    offers: offers.map(o => ({
      id: o.id, status: o.status, statusLabel: OFFER_STATUS[o.status] ?? o.status, jobTitle: o.jobTitle, salary: o.salary, hours: o.hours, startDate: ukDate(o.startDate), probation: o.probation,
      letter: o.letter, contract: o.contract, link: ["sent", "accepted"].includes(o.status) ? hubUrl(`/offer/${o.code}`) : null,
      createdBy: o.createdById ? people.get(o.createdById) ?? null : null, askedAt: iso(o.askedAt), decidedBy: o.decidedById ? people.get(o.decidedById) ?? null : null, decidedAt: iso(o.decidedAt), decisionNote: o.decisionNote,
      sentAt: iso(o.sentAt), signedName: o.signedName, signedAt: iso(o.signedAt), declinedAt: iso(o.declinedAt), declineNote: o.declineNote,
    })),
    onboarding: ob ? {
      startDate: ukDate(offers.find(o => o.id === ob.offerId)?.startDate ?? new Date()),
      items: ONBOARD_ITEMS.map(i => ({ key: i.key, label: i.label, note: i.note, auto: AUTO_ITEMS.includes(i.key), done: !!items[i.key]?.done, at: items[i.key]?.at ?? null, by: items[i.key]?.by ? people.get(items[i.key]!.by!) ?? null : null, text: items[i.key]?.note ?? "" })),
      formLink: hubUrl(`/starter/${ob.code}`), formSentAt: iso(ob.formSentAt), formDoneAt: iso(ob.starterAt), policies,
      rtwFiles: files.map(f => ({ id: f.id, name: f.name, at: f.createdAt.toISOString() })),
      references: refs.map(r => ({ id: r.id, name: r.name, email: r.email, relationship: r.relationship, requestedAt: iso(r.requestedAt), repliedAt: iso(r.repliedAt), replierName: r.replierName, reply: r.reply })),
      staffAt: iso(ob.staffAt), staffUserId: ob.staffUserId, financeSentAt: iso(ob.financeSentAt), financeDoneAt: iso(ob.financeDoneAt), financeDoneBy: ob.financeDoneById ? people.get(ob.financeDoneById) ?? null : null,
    } : null,
  };
}
export type RecOfferPanel = NonNullable<Awaited<ReturnType<typeof offerPanel>>>;

/** Write or change a draft offer (or one sent back). */
export async function saveOffer(me: RecMe, id: number, offerId: number | null, b: Record<string, unknown>) {
  const a = await myApplicant(me, id);
  if (!a) return err("Not found", 404);
  if (a.status !== "active") return err(a.status === "hired" ? "They're already hired" : "Bring them back before making an offer");
  const c = checkOffer(b, londonToday());
  if ("error" in c) return err(c.error);
  if (offerId) {
    const o = await prisma.recOffer.findFirst({ where: { id: offerId, applicantId: id } });
    if (!o) return err("Not found", 404);
    if (!["draft", "sent_back"].includes(o.status)) return err("Only a draft or an offer sent back can be changed. Withdraw it and write a new one.");
    await prisma.recOffer.update({ where: { id: offerId }, data: { ...c.ok, status: "draft" } });
    await log(id, me.userId, "offer", "Offer changed");
    return { ok: true as const, id: offerId };
  }
  if (await prisma.recOffer.count({ where: { applicantId: id, status: { in: LIVE_OFFER } } })) return err("They already have an offer in progress");
  const o = await prisma.recOffer.create({ data: { applicantId: id, ...c.ok, code: code(), createdById: me.userId } });
  await moveTo(a, "offer", me.userId);
  await log(id, me.userId, "offer", `Offer written: ${c.ok.jobTitle}, ${c.ok.salary}, starting ${longUkDate(c.ok.startDate)}`);
  return { ok: true as const, id: o.id };
}

/** ask | approve | send_back | send | withdraw */
export async function offerAction(me: RecMe, id: number, offerId: number, action: string, note: string | null) {
  const a = await myApplicant(me, id);
  const o = a ? await prisma.recOffer.findFirst({ where: { id: offerId, applicantId: id } }) : null;
  if (!a || !o) return err("Not found", 404);
  const approvers = parseIds(a.job.company.approverIds);
  const now = new Date();
  if (action === "ask") {
    if (!["draft", "sent_back"].includes(o.status)) return err("It isn't a draft");
    if (ukDate(o.startDate) < londonToday()) return err("The start date has passed: change it first");
    await prisma.recOffer.update({ where: { id: o.id }, data: { status: "pending", askedById: me.userId, askedAt: now, decidedById: null, decidedAt: null, decisionNote: null } });
    await log(id, me.userId, "offer", "Offer sent for a director's approval");
    const to = (await approverIdsFor(a.job.company)).filter(u => u !== me.userId);
    if (to.length) await notify(to, { kind: "rec_approval", title: `Approve an offer: ${a.name}, ${o.jobTitle} (${a.job.company.code})`, body: `${o.salary}, starting ${longUkDate(o.startDate)}`, link: `/recruitment/applicants/${id}` }).catch(() => null);
    return { ok: true as const };
  }
  if (action === "approve" || action === "send_back") {
    if (o.status !== "pending") return err("It isn't waiting for approval");
    if (!canApprove(me, approvers)) return err(approvers.length ? `Only ${a.job.company.name}'s named approvers can approve its offers` : "Only an admin can approve until approvers are named in Recruitment settings", 403);
    if (action === "send_back" && !note) return err("Say what needs changing");
    await prisma.recOffer.update({ where: { id: o.id }, data: { status: action === "approve" ? "approved" : "sent_back", decidedById: me.userId, decidedAt: now, decisionNote: note } });
    await log(id, me.userId, "offer", action === "approve" ? `Offer approved${note ? `: ${note}` : ""}` : `Offer sent back: ${note}`);
    const tell = [o.askedById, o.createdById].filter((u): u is number => !!u && u !== me.userId);
    if (tell.length) await notify([...new Set(tell)], { kind: "rec_approval", title: action === "approve" ? `Offer approved: ${a.name} (ready to send)` : `Offer sent back: ${a.name}`, body: note, link: `/recruitment/applicants/${id}` }).catch(() => null);
    return { ok: true as const };
  }
  if (action === "send") {
    if (o.status !== "approved") return err(o.status === "pending" ? "It's still waiting for approval" : "It needs a director's approval before it's sent");
    await prisma.recOffer.update({ where: { id: o.id }, data: { status: "sent", sentAt: now } });
    const link = hubUrl(`/offer/${o.code}`);
    const r = await sendToApplicant(a.email, a.job.company.name, `Your offer: ${o.jobTitle} at ${a.job.company.name}`,
      `Hello ${firstName(a.name)},\n\nWe're delighted to offer you the job of ${o.jobTitle} at ${a.job.company.name}.\n\nPlease read your offer and contract summary, then sign to accept, here:\n${link}\n\nIf you've any questions, just reply to this email.\n\n${a.job.company.name}`);
    await log(id, me.userId, "offer", r === "sent" ? "Offer emailed to them to sign" : "Offer ready to sign, but not emailed (email isn't set up for this address): send them the link from the offer");
    return { ok: true as const, link, emailed: r === "sent" };
  }
  if (action === "withdraw") {
    if (!LIVE_OFFER.includes(o.status)) return err("It can't be withdrawn now");
    await prisma.recOffer.update({ where: { id: o.id }, data: { status: "withdrawn" } });
    await log(id, me.userId, "offer", `Offer withdrawn${note ? `: ${note}` : ""}`);
    return { ok: true as const };
  }
  return err("Unknown action");
}

// ── The person's offer link: read, sign or decline ───────────────────────────────────────────

async function offerByCode(c: string) {
  if (!c || c.length > 80) return null;
  return prisma.recOffer.findUnique({ where: { code: c }, include: { applicant: { select: APPLICANT } } });
}

export async function publicOffer(c: string) {
  const o = await offerByCode(c);
  if (!o || !["sent", "accepted", "declined"].includes(o.status)) return null;
  return {
    company: o.applicant.job.company.name, code: o.applicant.job.company.code, name: o.applicant.name, jobTitle: o.jobTitle, salary: o.salary, hours: o.hours,
    startDate: longUkDate(o.startDate), probation: o.probation, letter: o.letter, contract: o.contract,
    status: o.status, signedName: o.signedName, signedAt: iso(o.signedAt),
  };
}

export async function answerOffer(c: string, b: Record<string, unknown>, ip: string) {
  const o = await offerByCode(c);
  if (!o || !["sent", "accepted", "declined"].includes(o.status)) return err("This offer link isn't working any more. Please reply to our email.", 404);
  if (o.status !== "sent") return err(o.status === "accepted" ? "You've already signed this offer" : "You've already declined this offer", 409);
  const a = o.applicant;
  if (b.decline === true) {
    const note = str(b.note, 1000) || null;
    const done = await prisma.recOffer.updateMany({ where: { id: o.id, status: "sent" }, data: { status: "declined", declinedAt: new Date(), declineNote: note } });
    if (!done.count) return err("This offer has already been answered", 409);
    await log(a.id, null, "offer", `They declined the offer${note ? `: ${note}` : ""}`);
    const team = [...new Set([...hiringTeam(a.job), o.createdById].filter((u): u is number => !!u))];
    if (team.length) await notify(team, { kind: "rec_team", title: `${a.name} declined the offer for ${o.jobTitle}`, body: note, link: `/recruitment/applicants/${a.id}` }).catch(() => null);
    return { ok: true as const, declined: true };
  }
  const name = str(b.name, 120);
  const signature = typeof b.signature === "string" && b.signature.startsWith("data:image/png;base64,") && b.signature.length < 400_000 ? b.signature : "";
  if (b.agree !== true) return err("Tick to say you've read and accept the offer and contract summary");
  if (name.length < 2) return err("Type your full name");
  if (!signature) return err("Sign in the box");
  // Only the first answer counts, even if sent twice at once
  const done = await prisma.recOffer.updateMany({ where: { id: o.id, status: "sent" }, data: { status: "accepted", signedName: name, signature, signedAt: new Date(), signedIp: ip.slice(0, 60) } });
  if (!done.count) return err("This offer has already been answered", 409);
  const ob = await prisma.recOnboarding.upsert({
    where: { applicantId: a.id },
    update: { offerId: o.id },
    create: { applicantId: a.id, offerId: o.id, code: code(), items: JSON.stringify({ contract: { done: true, at: new Date().toISOString(), by: null, note: "Signed with the offer" } }) },
  });
  if (ob.offerId === o.id) {
    const items = parseItems(ob.items);
    items.contract = { done: true, at: new Date().toISOString(), by: null, note: "Signed with the offer" };
    await prisma.recOnboarding.update({ where: { applicantId: a.id }, data: { items: JSON.stringify(items) } });
  }
  await moveTo(a, "offer_accepted", null);
  await log(a.id, null, "offer", `They signed the offer and contract summary as ${name}`);
  const pdf = signedOfferPdf({ ...o, signedName: name, signature, signedAt: new Date(), signedIp: ip }, a.job.company.name);
  await sendToApplicant(a.email, a.job.company.name, `Your signed offer: ${o.jobTitle} at ${a.job.company.name}`,
    `Hello ${firstName(a.name)},\n\nThank you for accepting. Your signed offer and contract summary are attached.\n\nNext, please fill in your new starter form (bank details, National Insurance number and an emergency contact) and read and sign our policies, here:\n${hubUrl(`/starter/${ob.code}`)}\n\nPlease also bring your right to work documents (for example your passport) so we can check them before your start date on ${longUkDate(o.startDate)}.\n\n${a.job.company.name}`,
    [{ name: "signed-offer.pdf", contentType: "application/pdf", base64: pdf.toString("base64") }]);
  await prisma.recOnboarding.update({ where: { applicantId: a.id }, data: { formSentAt: new Date() } });
  const team = [...new Set([...hiringTeam(a.job), o.createdById].filter((u): u is number => !!u))];
  if (team.length) await notify(team, { kind: "rec_team", title: `${a.name} signed the offer for ${o.jobTitle}`, body: `Starting ${longUkDate(o.startDate)}. Onboarding has started.`, link: `/recruitment/applicants/${a.id}` }).catch(() => null);
  return { ok: true as const, declined: false };
}

function signedOfferPdf(o: { jobTitle: string; letter: string; contract: string; signedName: string | null; signature: string | null; signedAt: Date | null; signedIp: string | null }, company: string) {
  return textPdf(`Offer: ${o.jobTitle}`, company, [{ heading: "Offer letter", text: o.letter }, { heading: "Contract summary", text: o.contract }], {
    png: o.signature,
    lines: [`Signed by ${o.signedName ?? ""} on ${o.signedAt ? o.signedAt.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" }) : ""} (UK time)`, `Signed online on the offer link${o.signedIp ? ` from ${o.signedIp}` : ""}`],
  });
}

// ── Onboarding ──────────────────────────────────────────────────────────────────────────────

async function myOnboarding(me: RecMe, id: number) {
  const a = await myApplicant(me, id);
  const ob = a ? await prisma.recOnboarding.findUnique({ where: { applicantId: id } }) : null;
  return a && ob ? { a, ob } : null;
}

async function setItem(applicantId: number, key: OnboardKey, done: boolean, by: number | null, note?: string) {
  const ob = await prisma.recOnboarding.findUnique({ where: { applicantId }, select: { items: true } });
  if (!ob) return;
  const items = parseItems(ob.items);
  items[key] = { done, at: new Date().toISOString(), by, note: note ?? items[key]?.note };
  await prisma.recOnboarding.update({ where: { applicantId }, data: { items: JSON.stringify(items) } });
}

/** Tick or untick a checklist item (not the automatic ones), with a note (kit sizes, induction date…). */
export async function onboardItem(me: RecMe, id: number, b: Record<string, unknown>) {
  const x = await myOnboarding(me, id);
  if (!x) return err("Not found", 404);
  if (!isOnboardKey(b.key) || AUTO_ITEMS.includes(b.key)) return err("That one ticks itself");
  const key = b.key;
  const done = b.done === true;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : undefined;
  if (key === "right_to_work" && done && !(await prisma.recApplicantFile.count({ where: { applicantId: id, kind: "right_to_work" } }))) return err("Add a copy of the documents you checked first");
  if (key === "references" && done && (await prisma.recReference.count({ where: { applicantId: id, repliedAt: { not: null } } })) < 2) return err("Two references are needed first");
  await setItem(id, key, done, me.userId, note);
  const label = ONBOARD_ITEMS.find(i => i.key === key)!.label;
  await log(id, me.userId, "onboarding", `${done ? "Ticked" : "Not done"}: ${label}${note ? ` (${note})` : ""}`);
  return { ok: true as const };
}

export async function addRightToWork(me: RecMe, id: number, f: { name: string; type: string; size: number; buffer: Buffer }) {
  const x = await myOnboarding(me, id);
  if (!x) return err("Not found", 404);
  if (![...CV_TYPES, ...WORK_TYPES].includes(f.type)) return err("Add a PDF or photo");
  if (f.size > MAX_CV_BYTES) return err("Files can be up to 10 MB");
  const { key, base64 } = await saveFile("recruitment", f.name, f.buffer, f.type);
  await prisma.recApplicantFile.create({ data: { applicantId: id, kind: "right_to_work", name: f.name.slice(0, 200), mime: f.type, size: f.size, fileKey: key, fileData: base64 } });
  await log(id, me.userId, "onboarding", `Right to work copy added: ${f.name.slice(0, 200)}`);
  return { ok: true as const };
}

/** Add a referee and email them their link (or record a reference had another way). */
export async function addReferee(me: RecMe, id: number, b: Record<string, unknown>) {
  const x = await myOnboarding(me, id);
  if (!x) return err("Not found", 404);
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase(), relationship = str(b.relationship, 120) || null;
  if (!name) return err("Add the referee's name");
  const manual = str(b.reply, 10000);
  if (!manual && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("Add the referee's email address");
  if ((await prisma.recReference.count({ where: { applicantId: id } })) >= 6) return err("That's plenty of referees");
  const r = await prisma.recReference.create({ data: { applicantId: id, name, email: email || "", relationship, code: code(), createdById: me.userId, ...(manual ? { reply: manual, replierName: name, repliedAt: new Date() } : {}) } });
  if (manual) {
    await log(id, me.userId, "onboarding", `Reference from ${name} added by hand`);
    await refsCheck(id);
    return { ok: true as const };
  }
  return requestReference(me, id, r.id);
}

export async function requestReference(me: RecMe, id: number, refId: number) {
  const x = await myOnboarding(me, id);
  const r = x ? await prisma.recReference.findFirst({ where: { id: refId, applicantId: id } }) : null;
  if (!x || !r) return err("Not found", 404);
  if (r.repliedAt) return err("They've already replied");
  const sent = await sendToApplicant(r.email, x.a.job.company.name, `Reference request: ${x.a.name}`,
    `Dear ${r.name},\n\n${x.a.name} has been offered the job of ${x.a.job.title} at ${x.a.job.company.name} and has given your name as a referee${r.relationship ? ` (${r.relationship})` : ""}.\n\nWe'd be very grateful if you could give a short reference here. It takes a few minutes:\n${hubUrl(`/reference/${r.code}`)}\n\nWhat you write is kept private to our recruitment team.\n\nThank you,\n${x.a.job.company.name}`);
  await prisma.recReference.update({ where: { id: r.id }, data: { requestedAt: new Date() } });
  await log(id, me.userId, "onboarding", sent === "sent" ? `Reference asked for from ${r.name}` : `Reference link for ${r.name} made, but not emailed (email isn't set up for this address)`);
  return { ok: true as const, emailed: sent === "sent", link: hubUrl(`/reference/${r.code}`) };
}

async function refsCheck(applicantId: number) {
  if ((await prisma.recReference.count({ where: { applicantId, repliedAt: { not: null } } })) >= 2) await setItem(applicantId, "references", true, null, "Two references received");
}

export async function publicReference(c: string) {
  const r = c && c.length < 80 ? await prisma.recReference.findUnique({ where: { code: c }, include: { applicant: { select: { name: true, status: true, job: { select: { title: true, company: { select: { name: true, code: true } } } } } } } }) : null;
  if (!r || !r.requestedAt || r.applicant.status === "disqualified" || r.applicant.status === "withdrawn") return null;
  return { referee: r.name, person: r.applicant.name, jobTitle: r.applicant.job.title, company: r.applicant.job.company.name, code: r.applicant.job.company.code, done: !!r.repliedAt };
}

export async function giveReference(c: string, b: Record<string, unknown>) {
  const r = c && c.length < 80 ? await prisma.recReference.findUnique({ where: { code: c }, include: { applicant: { select: { id: true, name: true, status: true, job: { select: { hiringManagerId: true, teamIds: true } } } } } }) : null;
  if (!r || !r.requestedAt) return err("This reference link isn't working any more", 404);
  const name = str(b.name, 120), dates = str(b.dates, 200), role = str(b.role, 300), text = str(b.text, 8000), rehire = str(b.rehire, 10);
  if (name.length < 2) return err("Type your name");
  if (!dates) return err("Say when they worked with you");
  if (text.length < 10) return err("Write a few lines about them");
  const reply = [`Dates: ${dates}`, role ? `Their role: ${role}` : "", rehire ? `Would employ them again: ${rehire === "yes" ? "Yes" : rehire === "no" ? "No" : "Not sure"}` : "", "", text].filter((l, i) => l || i === 3).join("\n");
  const done = await prisma.recReference.updateMany({ where: { id: r.id, repliedAt: null }, data: { reply, replierName: name, repliedAt: new Date() } });
  if (!done.count) return err("Thank you: this reference has already been given", 409);
  await log(r.applicant.id, null, "onboarding", `Reference received from ${r.name}`);
  await refsCheck(r.applicant.id);
  const team = hiringTeam(r.applicant.job);
  if (team.length) await notify(team, { kind: "rec_team", title: `Reference received for ${r.applicant.name}`, body: `From ${r.name}`, link: `/recruitment/applicants/${r.applicant.id}` }).catch(() => null);
  return { ok: true as const };
}

/** Email the new starter form link again. */
export async function sendStarterForm(me: RecMe, id: number) {
  const x = await myOnboarding(me, id);
  if (!x) return err("Not found", 404);
  if (x.ob.starterAt) return err("They've already filled it in");
  const sent = await sendToApplicant(x.a.email, x.a.job.company.name, `Your new starter form: ${x.a.job.company.name}`,
    `Hello ${firstName(x.a.name)},\n\nPlease fill in your new starter form (bank details, National Insurance number, address and an emergency contact) and read and sign our policies, here:\n${hubUrl(`/starter/${x.ob.code}`)}\n\n${x.a.job.company.name}`);
  await prisma.recOnboarding.update({ where: { applicantId: id }, data: { formSentAt: new Date() } });
  await log(id, me.userId, "onboarding", sent === "sent" ? "New starter form link emailed" : "New starter form link not emailed (email isn't set up for this address)");
  return { ok: true as const, emailed: sent === "sent", link: hubUrl(`/starter/${x.ob.code}`) };
}

async function onboardingByCode(c: string) {
  if (!c || c.length > 80) return null;
  return prisma.recOnboarding.findUnique({ where: { code: c }, include: { applicant: { select: APPLICANT } } });
}

export async function publicStarter(c: string) {
  const ob = await onboardingByCode(c);
  if (!ob || ob.applicant.status === "withdrawn" || ob.applicant.status === "disqualified") return null;
  const offer = await prisma.recOffer.findUnique({ where: { id: ob.offerId }, select: { startDate: true, jobTitle: true, status: true } });
  if (offer?.status !== "accepted") return null;
  const policies = await prisma.recPolicy.findMany({ where: { companyId: ob.applicant.job.companyId, active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, title: true, body: true, version: true } });
  return { company: ob.applicant.job.company.name, code: ob.applicant.job.company.code, name: ob.applicant.name, jobTitle: offer.jobTitle, startDate: longUkDate(offer.startDate), done: !!ob.starterAt, policies };
}

export async function submitStarter(c: string, b: Record<string, unknown>) {
  const ob = await onboardingByCode(c);
  if (!ob || ob.applicant.status === "withdrawn" || ob.applicant.status === "disqualified") return err("This link isn't working any more. Please reply to our email.", 404);
  if (ob.starterAt) return err("Thank you: you've already sent your form. If something has changed, reply to our email.", 409);
  const f = checkStarterForm(b, londonToday());
  if ("error" in f) return { error: f.error, status: 400, field: f.field };
  const policies = await prisma.recPolicy.findMany({ where: { companyId: ob.applicant.job.companyId, active: true }, select: { id: true, title: true, version: true } });
  const signed = Array.isArray(b.policyIds) ? b.policyIds.map(Number) : [];
  const missing = policies.filter(p => !signed.includes(p.id));
  if (missing.length) return { error: `Tick to say you've read and agree to: ${missing.map(p => p.title).join(", ")}`, status: 400, field: "policies" };
  const signName = str(b.signName, 120);
  if (policies.length && signName.length < 2) return { error: "Type your full name to sign the policies", status: 400, field: "signName" };
  const at = new Date().toISOString();
  const done = await prisma.recOnboarding.updateMany({
    where: { applicantId: ob.applicantId, starterAt: null },
    data: { starterSealed: seal(JSON.stringify(f.ok), "rec-starter"), starterAt: new Date(), policySigns: JSON.stringify(policies.map(p => ({ policyId: p.id, title: p.title, version: p.version, name: signName, at }))) },
  });
  if (!done.count) return err("Thank you: you've already sent your form.", 409);
  await setItem(ob.applicantId, "starter_form", true, null, "Filled in by them");
  await setItem(ob.applicantId, "policies", true, null, policies.length ? `${policies.length} signed` : "No policies set up to sign");
  await log(ob.applicantId, null, "onboarding", `They filled in the new starter form${policies.length ? ` and signed ${policies.length} ${policies.length === 1 ? "policy" : "policies"}` : ""}`);
  const team = hiringTeam(ob.applicant.job);
  if (team.length) await notify(team, { kind: "rec_team", title: `${ob.applicant.name} filled in their new starter form`, body: null, link: `/recruitment/applicants/${ob.applicantId}` }).catch(() => null);
  return { ok: true as const };
}

// ── The start date: staff login, staff file, Finance ─────────────────────────────────────────

/** Ready to become staff? Right to work must be checked; anything else missing is listed but doesn't stop it. */
function readiness(items: ReturnType<typeof parseItems>) {
  const missing = ONBOARD_ITEMS.filter(i => !items[i.key]?.done).map(i => i.label);
  return { blocked: !items.right_to_work?.done, missing };
}

export async function makeStaff(applicantId: number, byUserId: number | null, now = new Date()) {
  const ob = await prisma.recOnboarding.findUnique({ where: { applicantId }, include: { applicant: { select: APPLICANT } } });
  if (!ob) return err("Not found", 404);
  if (ob.staffAt) return err("They're already a staff record", 409);
  const offer = await prisma.recOffer.findUnique({ where: { id: ob.offerId } });
  if (!offer || offer.status !== "accepted") return err("The offer isn't signed");
  if (ukDate(offer.startDate) > londonToday(now)) return err(`Not until their start date, ${longUkDate(offer.startDate)}`);
  const items = parseItems(ob.items);
  if (readiness(items).blocked) return err("Their right to work must be checked before they start");
  // Only one run makes the record, even if the hourly check and a button press meet
  const claimed = await prisma.recOnboarding.updateMany({ where: { applicantId, staffAt: null }, data: { staffAt: now } });
  if (!claimed.count) return err("They're already a staff record", 409);
  const a = ob.applicant;
  const company = a.job.company;
  const email = a.email.toLowerCase();

  // Their Hub login: an existing one, or an invite to set a password
  let userId: number | null = null;
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, homeEntityId: true, role: true } });
  let loginNote: string;
  if (existing) {
    userId = existing.id;
    if (!existing.homeEntityId && company.entityId) await prisma.user.update({ where: { id: existing.id }, data: { homeEntityId: company.entityId } });
    loginNote = "linked to their existing Hub login";
  } else {
    await prisma.userInvite.updateMany({ where: { email, usedAt: null }, data: { expiresAt: new Date() } });
    const token = newInviteToken();
    await prisma.userInvite.create({ data: { token, email, name: a.name, role: "member", expiresAt: inviteExpiry(), homeEntityId: company.entityId,
      // A starter's login (13 Dec 2026): the basics only, and only the productions they're added to; an admin gives them more in Admin › Users
      permissions: JSON.stringify({ modules: ["productions", "venues", "tasks", "fun", "ask"], allProductions: false }) } });
    let mailed = false;
    if (mailConfigured() && !/\.test$/i.test(email)) {
      try { await sendInviteEmail(a.name, email, token); mailed = true; } catch (e) { console.error("[recruitment] invite email failed", (e as Error)?.message ?? e); }
    }
    loginNote = mailed ? "Hub login invite emailed" : "Hub login invite made (not emailed: send it from Users)";
  }

  // The staff file
  const file = async (kind: string, name: string, mime: string, buffer: Buffer) => {
    const { key, base64 } = await saveFile("staff-files", name, buffer, mime);
    await prisma.staffFile.create({ data: { userId, email, personName: a.name, entityId: company.entityId, kind, name, mime, size: buffer.length, fileKey: key, fileData: base64 ?? "", applicantId } });
  };
  await file("offer", `Signed offer - ${a.name}.pdf`, "application/pdf", signedOfferPdf(offer, company.name));
  const docs = await prisma.recApplicantFile.findMany({ where: { applicantId, kind: { in: ["right_to_work", "cv", "other"] } } });
  for (const d of docs) {
    const buf = await loadFile(d.fileKey, d.fileData);
    if (buf) await file(d.kind === "right_to_work" ? "right_to_work" : "document", d.name, d.mime, buf);
  }
  const refs = await prisma.recReference.findMany({ where: { applicantId, repliedAt: { not: null } } });
  if (refs.length) await file("reference", `References - ${a.name}.pdf`, "application/pdf", textPdf(`References: ${a.name}`, company.name, refs.map(r => ({ heading: `${r.name}${r.relationship ? ` (${r.relationship})` : ""}, ${r.repliedAt!.toLocaleDateString("en-GB", { timeZone: "Europe/London" })}`, text: r.reply ?? "" }))));
  if (ob.starterAt) {
    const f = JSON.parse(unseal(ob.starterSealed, "rec-starter") ?? "null") as StarterForm | null;
    const signs = JSON.parse(ob.policySigns || "[]") as { title: string; version: number; name: string; at: string }[];
    await file("starter_form", `New starter record - ${a.name}.pdf`, "application/pdf", textPdf(`New starter: ${a.name}`, `${company.name} · ${offer.jobTitle} · started ${longUkDate(offer.startDate)}`, [
      { heading: "Contact", text: f ? `Address: ${f.address}\nDate of birth: ${f.dateOfBirth.split("-").reverse().join("/")}` : "Not filled in" },
      { heading: "Emergency contact", text: f ? `${f.emergencyName} (${f.emergencyRelationship}), ${f.emergencyPhone}` : "Not filled in" },
      { heading: "Payroll", text: "Bank details and National Insurance number were sent to Finance for Sage. They aren't kept in this file." },
      { heading: "Policies signed", text: signs.length ? signs.map(s => `${s.title} (version ${s.version}): signed as ${s.name}, ${new Date(s.at).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" })}`).join("\n") : "None set up to sign" },
      { heading: "Onboarding checklist", text: ONBOARD_ITEMS.map(i => `${items[i.key]?.done ? "Done" : "Not done"}: ${i.label}${items[i.key]?.note ? ` (${items[i.key]!.note})` : ""}`).join("\n") },
    ]));
  }

  // The applicant is hired: kept with the staff record, not deleted on the applicant rules
  await prisma.recApplicant.update({ where: { id: applicantId }, data: { status: "hired", deleteAfter: null } });
  await moveTo(a, "hired", byUserId);
  await prisma.recOnboarding.update({ where: { applicantId }, data: { staffUserId: userId, financeSentAt: ob.starterAt ? now : null } });
  const hired = await prisma.recApplicant.count({ where: { jobId: a.job.id, status: "hired" } });
  if (a.job.status === "open" && hired >= a.job.numberToHire) await prisma.recJob.update({ where: { id: a.job.id }, data: { status: "filled", closedAt: now, events: { create: { userId: byUserId, text: `Filled: ${hired} hired` } } } });
  const missing = readiness(items).missing;
  await log(applicantId, byUserId, "onboarding", `Started today: staff record made (${loginNote}), documents filed${missing.length ? `. Still to do: ${missing.join(", ")}` : ""}`);

  // Finance: payroll details for Sage
  if (ob.starterAt) {
    const fin = await financeIds(company.entityId);
    if (fin.length) await notify(fin, { kind: "rec_payroll", title: `New starter for payroll: ${a.name} (${company.code})`, body: `Started ${longUkDate(offer.startDate)} as ${offer.jobTitle}. Add their details to Sage.`, link: `/recruitment/payroll/${applicantId}` }).catch(() => null);
  }
  const team = [...new Set([...hiringTeam(a.job), offer.createdById].filter((u): u is number => !!u && u !== byUserId))];
  if (team.length) await notify(team, { kind: "rec_team", title: `${a.name} starts today: staff record made`, body: missing.length ? `Still to do: ${missing.join(", ")}` : null, link: `/recruitment/applicants/${applicantId}` }).catch(() => null);
  return { ok: true as const, userId, missing };
}

/** Hourly on the live server: everyone whose start date has come and whose right to work is checked. */
export async function runStarters(now = new Date()) {
  const due = await prisma.recOnboarding.findMany({ where: { staffAt: null }, select: { applicantId: true, offerId: true } });
  let made = 0;
  for (const d of due) {
    const o = await prisma.recOffer.findUnique({ where: { id: d.offerId }, select: { startDate: true, status: true } });
    if (o?.status !== "accepted" || ukDate(o.startDate) > londonToday(now)) continue;
    const r = await makeStaff(d.applicantId, null, now).catch(e => ({ error: String(e), status: 500 }));
    if ("ok" in r) made++;
  }
  return { made };
}

/** The "Make staff record now" button on the record (only on or after the start date). */
export async function makeStaffNow(me: RecMe, id: number) {
  const x = await myOnboarding(me, id);
  if (!x) return err("Not found", 404);
  return makeStaff(id, me.userId);
}

async function financeIds(entityId: number | null) {
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  return users.filter(u => {
    if (u.role === "admin") return true;
    const p = parsePerms(u.permissions);
    if (!canAccess(p, "finance", u.role) || p.financeViewOnly) return false;
    const limit = p.entityIds ?? p.spaceEntityIds;
    return entityId == null || !Array.isArray(limit) || limit.map(Number).includes(entityId);
  }).map(u => u.id);
}

/** Finance only: the payroll details. Every look is logged on the applicant. */
export async function payrollDetails(viewer: { userId: number; role: string; permissions: string | null }, applicantId: number) {
  const ob = await prisma.recOnboarding.findUnique({ where: { applicantId }, include: { applicant: { select: APPLICANT } } });
  if (!ob || !ob.staffAt || !ob.starterAt) return null;
  if (!(await financeIds(ob.applicant.job.company.entityId)).includes(viewer.userId)) return "forbidden" as const;
  const offer = await prisma.recOffer.findUnique({ where: { id: ob.offerId } });
  const f = JSON.parse(unseal(ob.starterSealed, "rec-starter") ?? "null") as StarterForm | null;
  await log(applicantId, viewer.userId, "payroll", "Payroll details opened by Finance");
  const by = ob.financeDoneById ? (await prisma.user.findUnique({ where: { id: ob.financeDoneById }, select: { name: true } }))?.name ?? null : null;
  return {
    applicantId, name: ob.applicant.name, email: ob.applicant.email, company: ob.applicant.job.company.name, jobTitle: offer?.jobTitle ?? ob.applicant.job.title, salary: offer?.salary ?? "", hours: offer?.hours ?? null,
    startDate: offer ? longUkDate(offer.startDate) : "", details: f, damaged: !f, doneAt: iso(ob.financeDoneAt), doneBy: by,
  };
}

export async function payrollDone(viewer: { userId: number; role: string; permissions: string | null }, applicantId: number) {
  const ob = await prisma.recOnboarding.findUnique({ where: { applicantId }, include: { applicant: { select: { job: { select: { company: { select: { entityId: true } } } } } } } });
  if (!ob || !ob.staffAt) return err("Not found", 404);
  if (!(await financeIds(ob.applicant.job.company.entityId)).includes(viewer.userId)) return err("Finance only", 403);
  if (ob.financeDoneAt) return err("Already marked as added to Sage", 409);
  await prisma.recOnboarding.update({ where: { applicantId }, data: { financeDoneAt: new Date(), financeDoneById: viewer.userId } });
  await log(applicantId, viewer.userId, "payroll", "Finance added them to Sage payroll");
  return { ok: true as const };
}

// ── New starters list ───────────────────────────────────────────────────────────────────────

export async function listStarters(me: RecMe) {
  const companies = await myCompanies(me);
  const rows = await prisma.recOnboarding.findMany({
    where: { applicant: { job: { companyId: { in: companies.map(c => c.id) } } } },
    include: { applicant: { select: { id: true, name: true, email: true, job: { select: { title: true, company: { select: { code: true } } } } } } },
  });
  const offers = new Map((await prisma.recOffer.findMany({ where: { id: { in: rows.map(r => r.offerId) } }, select: { id: true, startDate: true, jobTitle: true } })).map(o => [o.id, o]));
  const files = await prisma.staffFile.groupBy({ by: ["applicantId"], where: { applicantId: { in: rows.map(r => r.applicantId) } }, _count: { _all: true } });
  const today = londonToday();
  return rows.map(r => {
    const o = offers.get(r.offerId);
    const items = parseItems(r.items);
    const start = o ? ukDate(o.startDate) : today;
    return {
      applicantId: r.applicantId, name: r.applicant.name, company: r.applicant.job.company.code, jobTitle: o?.jobTitle ?? r.applicant.job.title, startDate: start,
      done: ONBOARD_ITEMS.filter(i => items[i.key]?.done).length, of: ONBOARD_ITEMS.length, rtw: !!items.right_to_work?.done,
      staffAt: iso(r.staffAt), files: files.find(f => f.applicantId === r.applicantId)?._count._all ?? 0,
      payroll: r.financeDoneAt ? "done" : r.financeSentAt ? "with_finance" : r.starterAt ? "form_in" : "no_form",
      late: !r.staffAt && start <= today,
    };
  }).sort((x, y) => (x.staffAt ? 1 : 0) - (y.staffAt ? 1 : 0) || x.startDate.localeCompare(y.startDate));
}
export type RecStarterRow = Awaited<ReturnType<typeof listStarters>>[number];

/** A staff file document: recruitment staff for the company, and admins. */
export async function staffFileFor(me: RecMe, id: number) {
  const f = Number.isInteger(id) ? await prisma.staffFile.findUnique({ where: { id } }) : null;
  if (!f) return null;
  if (me.role !== "admin") {
    const companies = await myCompanies(me);
    const job = f.applicantId ? await prisma.recApplicant.findUnique({ where: { id: f.applicantId }, select: { job: { select: { companyId: true } } } }) : null;
    const mine = job ? companies.some(c => c.id === job.job.companyId) : companies.some(c => c.entityId != null && c.entityId === f.entityId);
    if (!mine) return null;
  }
  return f;
}

export async function staffFilesOf(me: RecMe, applicantId: number) {
  const a = await myApplicant(me, applicantId);
  if (!a) return [];
  return (await prisma.staffFile.findMany({ where: { applicantId }, orderBy: { id: "asc" }, select: { id: true, kind: true, name: true, createdAt: true } })).map(f => ({ ...f, createdAt: f.createdAt.toISOString() }));
}

// ── Settings: offer/contract templates and policies ──────────────────────────────────────────

export async function docSettings(me: RecMe) {
  const companies = await myCompanies(me);
  const ids = companies.map(c => c.id);
  const [templates, policies] = await Promise.all([
    prisma.recDocTemplate.findMany({ where: { companyId: { in: ids } }, orderBy: [{ companyId: "asc" }, { kind: "asc" }, { id: "asc" }] }),
    prisma.recPolicy.findMany({ where: { companyId: { in: ids } }, orderBy: [{ companyId: "asc" }, { sortOrder: "asc" }, { id: "asc" }] }),
  ]);
  const code = (id: number) => companies.find(c => c.id === id)?.code ?? "";
  return {
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    templates: templates.map(t => ({ id: t.id, companyId: t.companyId, company: code(t.companyId), kind: t.kind, name: t.name, body: t.body })),
    policies: policies.map(p => ({ id: p.id, companyId: p.companyId, company: code(p.companyId), title: p.title, body: p.body, version: p.version, active: p.active })),
  };
}
export type RecDocSettings = Awaited<ReturnType<typeof docSettings>>;

export async function saveDocTemplate(me: RecMe, id: number | null, b: Record<string, unknown>) {
  if (me.role !== "admin") return err("Only admins change templates and policies", 403);
  const companies = await myCompanies(me);
  const name = str(b.name, 120), body = str(b.body, 20000);
  const kind = b.kind === "contract" ? "contract" : "offer";
  if (!name || !body) return err("Add a name and the wording");
  if (id) {
    const t = await prisma.recDocTemplate.findUnique({ where: { id } });
    if (!t || !companies.some(c => c.id === t.companyId)) return err("Not found", 404);
    await prisma.recDocTemplate.update({ where: { id }, data: { name, body } });
    return { ok: true as const, id };
  }
  const companyId = Number(b.companyId);
  if (!companies.some(c => c.id === companyId)) return err("Choose a company");
  const t = await prisma.recDocTemplate.create({ data: { companyId, kind, name, body } });
  return { ok: true as const, id: t.id };
}

export async function deleteDocTemplate(me: RecMe, id: number) {
  if (me.role !== "admin") return err("Only admins change templates and policies", 403);
  const t = await prisma.recDocTemplate.findUnique({ where: { id } });
  if (!t || !(await myCompanies(me)).some(c => c.id === t.companyId)) return err("Not found", 404);
  await prisma.recDocTemplate.delete({ where: { id } });
  return { ok: true as const };
}

/** A policy's wording change makes a new version (earlier signatures keep theirs). */
export async function savePolicy(me: RecMe, id: number | null, b: Record<string, unknown>) {
  if (me.role !== "admin") return err("Only admins change templates and policies", 403);
  const companies = await myCompanies(me);
  const title = str(b.title, 160), body = str(b.body, 50000);
  if (!title || !body) return err("Add the policy's title and wording");
  if (id) {
    const p = await prisma.recPolicy.findUnique({ where: { id } });
    if (!p || !companies.some(c => c.id === p.companyId)) return err("Not found", 404);
    await prisma.recPolicy.update({ where: { id }, data: { title, body, active: b.active !== false, version: p.body !== body ? p.version + 1 : p.version } });
    return { ok: true as const, id };
  }
  const companyId = Number(b.companyId);
  if (!companies.some(c => c.id === companyId)) return err("Choose a company");
  const p = await prisma.recPolicy.create({ data: { companyId, title, body, sortOrder: await prisma.recPolicy.count({ where: { companyId } }) } });
  return { ok: true as const, id: p.id };
}

export async function deletePolicy(me: RecMe, id: number) {
  if (me.role !== "admin") return err("Only admins change templates and policies", 403);
  const p = await prisma.recPolicy.findUnique({ where: { id } });
  if (!p || !(await myCompanies(me)).some(c => c.id === p.companyId)) return err("Not found", 404);
  await prisma.recPolicy.delete({ where: { id } });
  return { ok: true as const };
}

