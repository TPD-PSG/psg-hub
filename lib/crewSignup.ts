// Replacing TeamTrack, stage 1c (7 Dec 2026): public crew sign-ups. Someone fills in the form; we email
// a confirm link (so the address is really theirs); once confirmed it waits on the Crew page for anyone
// with the Crew area to approve or decline. Approving adds them to the directory and emails them a
// private link to add their private details (never asked for on the public form).
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { canAccess, parsePerms } from "@/lib/permissions";
import { confirmOpen, DETAILS_DAYS, SIGNUP_TYPES, type SignupInput, type SignupType } from "@/lib/crewSignupCore";
import type { DirectoryType } from "@/lib/crewCore";
import { levelName, readGrades } from "@/lib/skillsCore";

const ORIGIN = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const newToken = () => crypto.randomBytes(24).toString("base64url");

async function mail(to: string, subject: string, paras: string[], button?: { href: string; label: string }) {
  if (!mailConfigured()) return false;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
    ${paras.map(p => `<p>${esc(p)}</p>`).join("")}
    ${button ? `<p><a href="${button.href}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${esc(button.label)}</a></p>` : ""}
    <p style="color:#5f626a;font-size:12px">Production Solutions Group. If this wasn't you, ignore this email.</p></div>`;
  try { await sendEmail({ to, subject, html }); return true; } catch (e) { console.error("[crew sign-up] email", e instanceof Error ? e.message : e); return false; }
}

/** Saves a sign-up and emails the confirm link. Someone already waiting with that email is updated, not doubled. */
/** hsPolicyVersionId: the H&S policy version they ticked as read (group H&S stage 2, 10 Dec 2026). */
export async function submitSignup(s: SignupInput, ip: string | null, selfGrades: Record<number, number> = {}, hsPolicyVersionId: number | null = null) {
  await clearUnconfirmed().catch(() => {});
  const had = await prisma.crewSignup.findFirst({ where: { email: s.email, status: "pending" }, orderBy: { createdAt: "desc" } });
  const data = { ...s, skills: JSON.stringify(s.skills), selfGrades: JSON.stringify(selfGrades), hsPolicyVersionId, ip, token: newToken(), confirmedAt: had?.confirmedAt ?? null, createdAt: new Date() };
  const row = had ? await prisma.crewSignup.update({ where: { id: had.id }, data }) : await prisma.crewSignup.create({ data });
  await mail(s.email, "Confirm your details for PSG crew", [
    `Hi ${s.name.split(/\s+/)[0]},`,
    "Thanks for asking to join our freelancer and crew list. Tap the button to confirm this is your email address. We'll look at your details once you have.",
  ], { href: `${ORIGIN()}/join-crew/confirm/${row.token}`, label: "Confirm my email" });
  return row;
}

/** The confirm link. Tells the Crew people there's one to look at (the first time only). */
export async function confirmSignup(token: string): Promise<"confirmed" | "already" | "expired" | "missing"> {
  const row = await prisma.crewSignup.findUnique({ where: { token } });
  if (!row || row.status !== "pending") return row ? "already" : "missing";
  if (row.confirmedAt) return "already";
  if (!confirmOpen(row.createdAt)) return "expired";
  await prisma.crewSignup.update({ where: { id: row.id }, data: { confirmedAt: new Date() } });
  const people = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  const ids = people.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "crew", u.role)).map(u => u.id);
  await notify(ids, { title: `${row.name} wants to join the crew list`, body: `${row.discipline}${row.basedIn ? ` · ${row.basedIn}` : ""}`, link: "/crew?signups=1", kind: "crew_signup" }).catch(() => {});
  return "confirmed";
}

export const SIGNUP_SELECT = {
  id: true, name: true, email: true, phone: true, discipline: true, skills: true, selfGrades: true, workerType: true, worksFor: true, company: true, basedIn: true,
  message: true, confirmedAt: true, createdAt: true,
} as const;

/** Confirmed sign-ups waiting for a decision, with anyone already in the directory under that email. */
export async function waitingSignups() {
  const rows = await prisma.crewSignup.findMany({ where: { status: "pending", confirmedAt: { not: null } }, select: SIGNUP_SELECT, orderBy: { confirmedAt: "asc" } });
  const emails = [...new Set(rows.map(r => r.email))];
  // Their own grades, by skill name (best first), for whoever decides
  const names = new Map((await prisma.skill.findMany({ select: { id: true, name: true } })).map(k => [k.id, k.name]));
  const known = emails.length ? await prisma.crew.findMany({ where: { email: { in: emails } }, select: { id: true, name: true, email: true } }) : [];
  return rows.map(r => {
    let skills: string[] = [];
    try { skills = JSON.parse(r.skills); } catch { /* none */ }
    const dup = known.find(k => (k.email ?? "").toLowerCase() === r.email);
    const grades = Object.entries(readGrades(r.selfGrades)).filter(([id]) => names.has(Number(id)))
      .map(([id, lv]) => ({ skill: names.get(Number(id))!, level: levelName(lv), n: lv })).sort((a, b) => b.n - a.n || a.skill.localeCompare(b.skill))
      .map(({ skill, level }) => ({ skill, level }));
    const { selfGrades: _g, ...rest } = r; void _g;
    return { ...rest, skills, grades, typeLabel: SIGNUP_TYPES[r.workerType as SignupType] ?? r.workerType, already: dup ? { id: dup.id, name: dup.name } : null };
  });
}
export const waitingCount = () => prisma.crewSignup.count({ where: { status: "pending", confirmedAt: { not: null } } });

/** Approve: add them to the directory and email a private link to add their private details. */
export async function approveSignup(id: number, userId: number, workerType: DirectoryType) {
  const row = await prisma.crewSignup.findUnique({ where: { id } });
  if (!row || row.status !== "pending" || !row.confirmedAt) return { error: "That sign-up isn't waiting any more", status: 409 } as const;
  const detailsToken = newToken();
  const crew = await prisma.crew.create({
    data: {
      name: row.name, discipline: row.discipline, email: row.email, phone: row.phone, company: row.company,
      workerType, isFreelance: workerType === "freelancer", worksFor: row.worksFor, skills: row.skills, selfGrades: row.selfGrades,
      notes: [row.basedIn ? `Based in ${row.basedIn}.` : null, row.message ? `When they signed up: ${row.message}` : null].filter(Boolean).join("\n") || null,
      detailsToken, detailsUntil: new Date(Date.now() + DETAILS_DAYS * 86_400_000),
    },
  });
  await prisma.crewSignup.update({ where: { id }, data: { status: "approved", decidedById: userId || null, decidedAt: new Date(), crewId: crew.id } });
  // They read the H&S policy on the form: it counts as signed for that version
  if (row.hsPolicyVersionId && (await prisma.hsPolicyVersion.findUnique({ where: { id: row.hsPolicyVersionId }, select: { id: true } }))) {
    await prisma.hsPolicyRead.create({ data: { versionId: row.hsPolicyVersionId, crewId: crew.id, name: row.name, via: "signup", signedAt: row.createdAt } }).catch(() => null);
  }
  const emailed = await mail(row.email, "You're on our crew list", [
    `Hi ${row.name.split(/\s+/)[0]},`,
    "Good news: you're now on Production Solutions Group's freelancer and crew list, so we can offer you work.",
    `Before your first job, please add your private details (date of birth, NI number, next of kin, and anything medical or dietary we should know). They're stored encrypted and only a few named people can see them. The link works for ${DETAILS_DAYS} days.`,
  ], { href: `${ORIGIN()}/crew-details/${detailsToken}`, label: "Add my details" });
  return { crewId: crew.id, emailed } as const;
}

/** Send someone a fresh link to add their private details (8 Dec 2026): for a lost email or a link
 *  that ran out. Any older link stops working. */
export async function resendDetailsLink(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true, email: true } });
  if (!c) return { error: "Not found", status: 404 } as const;
  if (!c.email) return { error: `Add an email address for ${c.name} first`, status: 400 } as const;
  const detailsToken = newToken();
  const until = new Date(Date.now() + DETAILS_DAYS * 86_400_000);
  await prisma.crew.update({ where: { id: c.id }, data: { detailsToken, detailsUntil: until } });
  const emailed = await mail(c.email, "Add your private details for PSG", [
    `Hi ${c.name.split(/\s+/)[0]},`,
    `Please add your private details (date of birth, NI number, next of kin, and anything medical or dietary we should know). They're stored encrypted and only a few named people can see them. The link works for ${DETAILS_DAYS} days; any earlier link from us no longer works.`,
  ], { href: `${ORIGIN()}/crew-details/${detailsToken}`, label: "Add my details" });
  return { emailed, email: c.email, until: until.toISOString() } as const;
}

/** Decline: nothing about them is kept (they never became one of our people). */
export async function declineSignup(id: number) {
  const row = await prisma.crewSignup.findUnique({ where: { id }, select: { status: true } });
  if (!row || row.status !== "pending") return { error: "That sign-up isn't waiting any more", status: 409 } as const;
  await prisma.crewSignup.delete({ where: { id } });
  return { ok: true } as const;
}

/** Sign-ups never confirmed within a week are deleted (run on each new sign-up). */
export const clearUnconfirmed = () => prisma.crewSignup.deleteMany({ where: { status: "pending", confirmedAt: null, createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
