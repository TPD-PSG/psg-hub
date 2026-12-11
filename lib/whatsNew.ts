// What's new (Dec 2026): release notes, who sees them, the What's new page and the Monday email.
// Notes added with each change live in content/whats-new.json and are copied into the database the
// first time they're seen (never overwritten, so edits made in Admin › What's new stick). Admins can
// also add notes by hand, hide them, and pick the week's highlight.
import { readFile, stat } from "fs/promises";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { spacesFor, homeSpaceFor } from "@/lib/spaces";
import { companyLimit } from "@/lib/companyScope";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { wantsEmail } from "@/lib/notifyPrefs";
import { AREAS, SUMMARY_MAX, areaKey, uncut, isAccess, notesForViewer, pickHighlight, resolveLink, weekSpan, whatsNewEmail, emailSubject, lastWeek, type Viewer, type EmailNote } from "@/lib/whatsNewCore";

export const SHOT_DIR = process.env.NODE_ENV === "production" ? "/data/release-notes" : join(process.cwd(), "public", "release-notes");
const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
export const shotUrl = (file: string | null) => (file ? `/api/whats-new/shot/${file}` : null);

// ── Notes from content/whats-new.json ──────────────────────────────────────

type FileNote = { key: string; title: string; summary: string; area: string; link?: string; access?: string; shippedAt: string; highlight?: boolean };
let syncedMtime = 0;

/** Copy any new notes from content/whats-new.json into the database (once per change to the file). */
export async function syncReleaseNotes(file = join(process.cwd(), "content", "whats-new.json")) {
  const m = await stat(file).then(s => s.mtimeMs, () => 0);
  if (!m || m === syncedMtime) return 0;
  const list = JSON.parse(await readFile(file, "utf8")) as FileNote[];
  const stored = new Map((await prisma.releaseNote.findMany({ where: { key: { not: null } }, select: { id: true, key: true, summary: true } })).map(n => [n.key!, n]));
  let added = 0;
  for (const n of list) {
    const area = areaKey(n.area);
    const was = n.key ? stored.get(n.key) : undefined;
    // A note saved before 11 Dec 2026 was cut off at 300 characters: put the rest back, unless it's been edited since
    const full = was ? uncut(was.summary, n.summary) : null;
    if (was && full) await prisma.releaseNote.update({ where: { id: was.id }, data: { summary: full } }).catch(() => null);
    if (!n.key || was || !n.title || !n.summary || !area || isNaN(Date.parse(n.shippedAt))) continue;
    await prisma.releaseNote.create({ data: { key: n.key, title: n.title.slice(0, 120), summary: n.summary.slice(0, SUMMARY_MAX), area, link: n.link ?? null,
      access: isAccess(n.access) ? n.access : AREAS.find(a => a.key === area)!.access, shippedAt: new Date(n.shippedAt), highlight: n.highlight === true } }).then(() => added++, () => null);
  }
  syncedMtime = m;
  return added;
}

// ── Who sees what ───────────────────────────────────────────────────────────

type Who = { id: number; role: string; permissions: string | null };
export type ViewerInfo = Viewer & { spaceSlugs: Record<string, string | undefined> };

/** What one person can open, and whether they're TWS-only (their home is the TWS space and they're limited to it). */
export async function viewerFor(u: Who): Promise<ViewerInfo> {
  const perms = parsePerms(u.permissions);
  const spaces = await spacesFor({ id: u.id, role: u.role }).catch(() => []);
  const kinds = new Set(spaces.map(s => s.kind ?? "workshop"));
  const spaceSlugs: Record<string, string | undefined> = {};
  for (const s of spaces) spaceSlugs[s.kind ?? "workshop"] ??= s.slug;
  let twsOnly = false;
  if (u.role !== "admin" && u.role !== "client") {
    const home = await homeSpaceFor(u.id).catch(() => null);
    if ((home?.kind ?? null) === "workshop") {
      if (u.role !== "member") twsOnly = true;
      else {
        const limit = await companyLimit(u.id);
        twsOnly = !!limit && limit.length > 0 && limit.every(id => spaces.some(s => s.id === id && (s.kind ?? "workshop") === "workshop"));
      }
      spaceSlugs.workshop = home!.slug;
    }
  }
  return { role: u.role, modules: m => canAccess(perms, m, u.role), spaces: kinds, twsOnly, spaceSlugs };
}

export type NoteRow = Awaited<ReturnType<typeof prisma.releaseNote.findMany>>[number];
export type NoteOut = { id: number; title: string; summary: string; area: string; href: string; screenshotUrl: string | null; shippedAt: string; highlight: boolean };
const toOut = (n: NoteRow, v: ViewerInfo): NoteOut => ({ id: n.id, title: n.title, summary: n.summary, area: n.area, href: resolveLink(n.link, v.spaceSlugs), screenshotUrl: shotUrl(n.screenshot), shippedAt: n.shippedAt.toISOString(), highlight: n.highlight });

/** The What's new page for one person: published notes they can see, newest first. */
export async function notesFor(u: Who, limit = 200) {
  await syncReleaseNotes().catch(() => 0);
  const v = await viewerFor(u);
  const rows = await prisma.releaseNote.findMany({ where: { published: true, shippedAt: { lte: new Date() } }, orderBy: { shippedAt: "desc" }, take: 600 });
  return { notes: notesForViewer(rows, v).slice(0, limit).map(n => toOut(n, v)), twsOnly: v.twsOnly, roadmap: v.spaceSlugs.workshop ? `/spaces/${v.spaceSlugs.workshop}/roadmap` : "/roadmap" };
}

/** Is there something new for this person since they last looked? (the dot on Help) */
export async function hasUnseen(u: Who & { whatsNewSeenAt: Date | null }) {
  await syncReleaseNotes().catch(() => 0);
  const since = u.whatsNewSeenAt ?? new Date(Date.now() - 14 * 86_400_000); // new people: the last fortnight
  const rows = await prisma.releaseNote.findMany({ where: { published: true, shippedAt: { gt: since, lte: new Date() } }, take: 200 });
  if (!rows.length) return false;
  return notesForViewer(rows, await viewerFor(u)).length > 0;
}

// ── The Monday email ────────────────────────────────────────────────────────

const RECIPIENT_SELECT = { id: true, name: true, email: true, role: true, permissions: true } as const;

/** Everyone the email could go to: active logins other than clients and designers. */
const recipients = () => prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member", "freelancer"] } }, select: RECIPIENT_SELECT });

/** One person's email for a week, or null if there's nothing new for them. */
export async function emailFor(u: Who & { name: string }, week: string, reach: Map<number, number>, rows: NoteRow[], sentOn = new Date(), origin = ORIGIN()) {
  const v = await viewerFor(u);
  const mine = notesForViewer(rows, v);
  if (!mine.length) return null;
  const toNote = (n: NoteRow): EmailNote => ({ id: n.id, title: n.title, summary: n.summary, area: n.area, href: resolveLink(n.link, v.spaceSlugs), screenshotUrl: shotUrl(n.screenshot) });
  const hl = pickHighlight(mine, reach);
  const kind = v.twsOnly ? "tws" as const : "psg" as const;
  const html = whatsNewEmail({ kind, firstName: (u.name || "there").split(/\s+/)[0], sentOn, week, origin, highlight: hl ? toNote(hl) : null, notes: mine.map(toNote),
    roadmapHref: v.spaceSlugs.workshop ? `/spaces/${v.spaceSlugs.workshop}/roadmap` : "/roadmap" });
  return { kind, html, subject: emailSubject(kind, week), count: mine.length };
}

/** The week's published notes, and how many people each one reaches (for the highlight when none is picked). */
export async function weekNotes(week: string) {
  const { from, to } = weekSpan(week);
  const rows = await prisma.releaseNote.findMany({ where: { published: true, shippedAt: { gte: from, lt: to } }, orderBy: { shippedAt: "asc" } });
  const reach = new Map<number, number>();
  if (rows.length) for (const u of await recipients()) for (const n of notesForViewer(rows, await viewerFor(u))) reach.set(n.id, (reach.get(n.id) ?? 0) + 1);
  return { rows, reach };
}

export type SendResult = { week: string; sent: number; nothingNew: number; optedOut: number; already: number; failed: number; mailOn: boolean };

/** Send last week's email to everyone who has something new and hasn't turned it off. Never twice. */
export async function sendWeekly(opts: { now?: Date; week?: string; onlyUserIds?: number[]; dryRun?: boolean } = {}): Promise<SendResult> {
  const now = opts.now ?? new Date();
  const week = opts.week ?? lastWeek(now);
  await syncReleaseNotes().catch(() => 0);
  const res: SendResult = { week, sent: 0, nothingNew: 0, optedOut: 0, already: 0, failed: 0, mailOn: mailConfigured() };
  const { rows, reach } = await weekNotes(week);
  let people = await recipients();
  if (opts.onlyUserIds) people = people.filter(p => opts.onlyUserIds!.includes(p.id));
  if (!rows.length) { res.nothingNew = people.length; return res; }
  const done = new Set((await prisma.whatsNewSend.findMany({ where: { week, userId: { in: people.map(p => p.id) } }, select: { userId: true } })).map(s => s.userId));
  const want = await wantsEmail(people.map(p => p.id), "whats_new");
  for (const u of people) {
    if (done.has(u.id)) { res.already++; continue; }
    if (!want.has(u.id)) { res.optedOut++; continue; }
    const e = await emailFor(u, week, reach, rows, now);
    if (!e) { res.nothingNew++; continue; }
    if (opts.dryRun || !res.mailOn || !u.email) { res.sent += opts.dryRun ? 1 : 0; continue; }
    // Claim the send first, so two runs at once can't both email this person (round 4 audit)
    const claim = await prisma.whatsNewSend.create({ data: { userId: u.id, week, kind: e.kind } }).catch(() => null);
    if (!claim) { res.already++; continue; }
    try {
      await sendEmail({ to: u.email, subject: e.subject, html: e.html });
      res.sent++;
    } catch (err) {
      await prisma.whatsNewSend.delete({ where: { id: claim.id } }).catch(() => null);
      res.failed++;
      console.error("[whats-new] email", err instanceof Error ? err.message : err);
    }
  }
  return res;
}
