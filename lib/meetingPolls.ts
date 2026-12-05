// Meeting polls (Dec 2026), server side. PSG staff make polls; the people invited vote in the Hub
// (tied to their account) or on the no-login link /p/<code> (name typed, a key kept in their
// browser so they can change their answers). Only the organiser, the Hub people invited and admins
// see a poll in the Hub; the link shows only that poll.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { showWhere, type AskViewer } from "@/lib/askData";
import { bestSlot, isExpired, lengthText, pollIcs, sameName, scoreSlots, slotText, votingState, whereLine, type Answer } from "./meetingPollsCore.ts";

export const newPollCode = () => crypto.randomBytes(24).toString("base64url");

export const POLL_INCLUDE = {
  owner: { select: { id: true, name: true, email: true } },
  production: { select: { id: true, name: true, logoUrl: true } },
  slots: { orderBy: { startAt: "asc" as const } },
  invitees: { orderBy: { id: "asc" as const }, include: { user: { select: { id: true, name: true, email: true } } } },
  votes: true,
} as const;
export type PollRow = NonNullable<Awaited<ReturnType<typeof loadPoll>>>;

export const loadPoll = (where: { id: number } | { code: string }) => prisma.meetingPoll.findUnique({ where, include: POLL_INCLUDE });

export function canSeePoll(p: { ownerId: number; invitees: { userId: number | null }[] }, me: { userId: number; role: string }) {
  return me.role === "admin" || p.ownerId === me.userId || p.invitees.some(i => i.userId === me.userId);
}
/** A show's poll is also open to PSG staff who can see that show (its Polls tab), as well as everyone above. */
export async function canOpenPoll(p: { ownerId: number; productionId: number | null; invitees: { userId: number | null }[] }, v: AskViewer) {
  if (canSeePoll(p, v)) return true;
  if (!p.productionId || (v.role !== "admin" && v.role !== "member")) return false;
  return (await prisma.production.count({ where: { id: p.productionId, ...showWhere(v, null) } })) > 0;
}
export const canRunPoll = (p: { ownerId: number }, me: { userId: number; role: string }) => me.role === "admin" || p.ownerId === me.userId;

/** Which vote keys count as each must-attend person: their Hub key, and (outside people) any link vote under their name. */
function mustKeys(p: PollRow) {
  const linkVoters = new Map<string, string>();
  for (const v of p.votes) if (v.voterKey.startsWith("k:")) linkVoters.set(v.voterKey, v.name);
  return p.invitees.filter(i => i.mustAttend).map(i => ({
    inviteeId: i.id,
    voterKeys: [...(i.userId ? [`u:${i.userId}`] : []), ...[...linkVoters].filter(([, n]) => sameName(n, i.name)).map(([k]) => k)],
  }));
}

/** The results grid: one row per person (voted or not), each time's totals and rank, and the best time. */
export function pollResults(p: PollRow, me: { userId: number; role: string }) {
  const must = mustKeys(p);
  const scores = scoreSlots(p.slots, p.votes, must);
  const best = bestSlot(scores);
  // People who voted, by key, with their answers
  const rows = new Map<string, { key: string; name: string; userId: number | null; inviteeId: number | null; must: boolean; voted: boolean; answers: Record<number, Answer> }>();
  for (const v of p.votes) {
    const r = rows.get(v.voterKey) ?? { key: v.voterKey, name: v.name, userId: v.userId, inviteeId: null, must: false, voted: true, answers: {} };
    r.answers[v.slotId] = v.answer as Answer;
    rows.set(v.voterKey, r);
  }
  // Tie each invitee to their votes (Hub people by account, outside people by name), or show them as not voted yet
  for (const i of p.invitees) {
    const name = i.user?.name ?? i.name;
    const key = i.userId ? `u:${i.userId}` : [...rows.values()].find(r => r.inviteeId == null && r.key.startsWith("k:") && sameName(r.name, i.name))?.key;
    const r = key ? rows.get(key) : undefined;
    if (r) { r.inviteeId = i.id; r.must = i.mustAttend; r.name = name; }
    else rows.set(`i:${i.id}`, { key: `i:${i.id}`, name, userId: i.userId, inviteeId: i.id, must: i.mustAttend, voted: false, answers: {} });
  }
  const people = [...rows.values()].sort((a, b) => Number(b.must) - Number(a.must) || Number(b.voted) - Number(a.voted) || a.name.localeCompare(b.name));
  const invitedHub = p.invitees.some(i => i.userId === me.userId);
  return {
    poll: {
      id: p.id, code: p.code, title: p.title, lengthMins: p.lengthMins, whereKind: p.whereKind, whereText: p.whereText, note: p.note,
      closesAt: p.closesAt?.toISOString() ?? null, ifNeedBe: p.ifNeedBe, showVotes: p.showVotes, linkOn: p.linkOn, status: p.status,
      confirmedSlotId: p.confirmedSlotId, createdAt: p.createdAt.toISOString(), owner: { id: p.owner.id, name: p.owner.name }, production: p.production ? { id: p.production.id, name: p.production.name } : null, meetingId: p.meetingId,
      videoLink: p.videoLink, confirmedAt: p.confirmedAt?.toISOString() ?? null,
    },
    // Who the invite goes to (names only): the organiser can see who'll get an email and who won't
    ...(canRunPoll(p, me) ? { invite: inviteSummary(p) } : {}),
    slots: p.slots.map(s => ({ id: s.id, startAt: s.startAt.toISOString() })),
    scores, bestSlotId: best?.slotId ?? null,
    people,
    invitees: p.invitees.map(i => ({ id: i.id, name: i.user?.name ?? i.name, email: i.user ? null : i.email, userId: i.userId, mustAttend: i.mustAttend })),
    votedCount: people.filter(r => r.voted).length,
    invitedCount: p.invitees.length,
    me: { canRun: canRunPoll(p, me), canVote: invitedHub || p.ownerId === me.userId || me.role === "admin", myAnswers: Object.fromEntries(p.votes.filter(v => v.voterKey === `u:${me.userId}`).map(v => [v.slotId, v.answer])) },
    voting: votingState(p),
  };
}

/** What the no-login vote page shows: the poll, and (if the organiser allows) who said what. Never emails. */
export function publicPoll(p: PollRow, voterKey: string | null) {
  const scores = scoreSlots(p.slots, p.votes, []);
  const voters = new Map<string, { name: string; answers: Record<number, Answer> }>();
  for (const v of p.votes) {
    const r = voters.get(v.voterKey) ?? { name: v.name, answers: {} };
    r.answers[v.slotId] = v.answer as Answer;
    voters.set(v.voterKey, r);
  }
  const mine = voterKey ? voters.get(`k:${voterKey}`) : undefined;
  return {
    title: p.title, organiser: p.owner.name, production: p.production?.name ?? null, showLogo: !!p.production?.logoUrl,
    lengthMins: p.lengthMins, whereKind: p.whereKind, whereText: p.whereText, note: p.note,
    closesAt: p.closesAt?.toISOString() ?? null, ifNeedBe: p.ifNeedBe, showVotes: p.showVotes,
    status: p.status, confirmedSlotId: p.confirmedSlotId,
    slots: p.slots.map(s => {
      const sc = scores.find(x => x.slotId === s.id)!;
      return { id: s.id, startAt: s.startAt.toISOString(), ...(p.showVotes ? { yes: sc.yes, maybe: sc.maybe, no: sc.no } : {}) };
    }),
    others: p.showVotes ? [...voters].filter(([k]) => k !== `k:${voterKey}`).map(([, v]) => v) : [],
    voterCount: voters.size,
    mine: mine ? { name: mine.name, answers: mine.answers } : null,
    voting: votingState(p, new Date(), true),
  };
}

/** Save one person's answers for a poll: every time answered replaces what they said before. */
export async function saveVotes(pollId: number, voterKey: string, name: string, userId: number | null, answers: Map<number, Answer>) {
  await prisma.$transaction([
    prisma.meetingPollVote.deleteMany({ where: { pollId, voterKey } }),
    prisma.meetingPollVote.createMany({ data: [...answers].map(([slotId, answer]) => ({ pollId, slotId, voterKey, name, userId, answer })) }),
  ]);
}

/** The daily clean-up: polls whose last time was over 90 days ago go, with their votes and link. */
export async function deleteOldPolls(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 80 * 86_400_000); // a margin; isExpired decides
  const old = await prisma.meetingPoll.findMany({ where: { createdAt: { lt: cutoff } }, select: { id: true, createdAt: true, slots: { select: { startAt: true } } } });
  const ids = old.filter(p => isExpired(p.slots, p.createdAt, now)).map(p => p.id);
  if (ids.length) await prisma.meetingPoll.deleteMany({ where: { id: { in: ids } } });
  return ids.length;
}

// ── Stage 2: the confirmed meeting's invite ─────────────────────────────────

const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Everyone the invite email goes to: the organiser and everyone invited who has an email, once each. */
export function inviteRecipients(p: PollRow) {
  const out = new Map<string, { name: string; email: string; userId: number | null }>();
  const add = (name: string, email: string | null | undefined, userId: number | null) => {
    const e = email?.trim().toLowerCase();
    if (e && !out.has(e)) out.set(e, { name, email: e, userId });
  };
  add(p.owner.name, p.owner.email, p.owner.id);
  for (const i of p.invitees) add(i.user?.name ?? i.name, i.user?.email ?? i.email, i.userId);
  return [...out.values()];
}
function inviteSummary(p: PollRow) {
  const to = inviteRecipients(p);
  const noEmail = p.invitees.filter(i => !(i.user?.email ?? i.email)).map(i => i.user?.name ?? i.name);
  return { to: to.map(r => r.name), noEmail, mailOn: mailConfigured() };
}

/** The calendar file for the poll's chosen time (or its cancellation). */
export function icsFor(p: PollRow, cancel = false): string | null {
  const slot = p.slots.find(s => s.id === p.confirmedSlotId);
  if (!slot) return null;
  const desc = [whereLine(p), p.note, `Organised by ${p.owner.name} in the PSG Hub.`].filter(Boolean).join("\n\n");
  const location = p.whereKind === "teams" || p.whereKind === "zoom" ? p.videoLink : p.whereText;
  return pollIcs({ id: p.id, seq: p.inviteSeq, title: p.production ? `${p.title} · ${p.production.name}` : p.title, start: slot.startAt, lengthMins: p.lengthMins, location, description: desc, url: `${ORIGIN()}/meeting-polls/${p.id}`, cancel });
}

export type InviteResult = { to: number; emailed: number; failed: number; mailOn: boolean };

/** Email the invite (with its .ics) to everyone with an email, or tell them it's cancelled. Never throws. */
export async function sendPollInvites(p: PollRow, kind: "confirmed" | "updated" | "cancelled"): Promise<InviteResult> {
  const to = inviteRecipients(p);
  const slot = p.slots.find(s => s.id === p.confirmedSlotId);
  const res: InviteResult = { to: to.length, emailed: 0, failed: 0, mailOn: mailConfigured() };
  if (!slot || !to.length || !res.mailOn) return res;
  const ics = icsFor(p, kind === "cancelled");
  const when = slotText(slot.startAt, p.lengthMins);
  const subject = kind === "cancelled" ? `Cancelled: ${p.title}, ${when}` : kind === "updated" ? `Updated: ${p.title}, ${when}` : `Meeting set: ${p.title}, ${when}`;
  const line = kind === "cancelled" ? "This meeting has been cancelled. Opening the attached file takes it out of your calendar."
    : kind === "updated" ? "The details of this meeting have changed. Open the attached file to update your calendar."
    : "The time for this meeting has been chosen. Open the attached file to add it to your calendar.";
  const where = whereLine(p);
  const link = (p.whereKind === "teams" || p.whereKind === "zoom") && p.videoLink ? p.videoLink : null;
  const rows: [string, string][] = [["When", when], ["How long", lengthText(p.lengthMins)], ["Where", where], ...(p.production ? [["For", p.production.name] as [string, string]] : []), ["Organiser", p.owner.name]];
  for (const r of to) {
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
      <p>Hi ${esc(r.name.split(/\s+/)[0])},</p><p>${esc(line)}</p>
      <p style="font-size:18px;font-weight:bold;margin:16px 0 8px">${esc(p.title)}</p>
      <table style="border-collapse:collapse;margin:0 0 12px">${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5f626a;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;font-weight:bold">${esc(v)}</td></tr>`).join("")}</table>
      ${p.note && kind !== "cancelled" ? `<p style="white-space:pre-wrap">${esc(p.note)}</p>` : ""}
      ${link && kind !== "cancelled" ? `<p><a href="${esc(link)}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Join the meeting</a></p>` : ""}
      <p style="color:#5f626a;font-size:12px">Sent from the PSG Hub by ${esc(p.owner.name)} · Production Solutions Group.</p></div>`;
    try {
      await sendEmail({ to: r.email, subject, html, attachments: ics ? [{ name: "meeting.ics", contentType: "text/calendar", base64: Buffer.from(ics).toString("base64") }] : undefined });
      res.emailed++;
    } catch (e) {
      res.failed++;
      console.error("[meeting polls] email", e instanceof Error ? e.message : e);
    }
  }
  return res;
}

// ── Stage 3: a show's poll becomes a meeting in the show ────────────────────

/**
 * Keep the show's Meetings list and schedule in step with the poll: on confirm (or a move or new
 * link) the meeting and a "Meeting" schedule entry are made or updated; when it's called off the
 * schedule entry goes, and the meeting goes too unless someone has started its agenda, minutes,
 * transcript or actions (then it stays, for them to tidy up).
 */
export async function syncShowMeeting(p: PollRow): Promise<void> {
  if (!p.productionId) return;
  const slot = p.status === "confirmed" ? p.slots.find(s => s.id === p.confirmedSlotId) : undefined;
  if (slot) {
    const end = new Date(slot.startAt.getTime() + p.lengthMins * 60_000);
    const location = whereLine(p);
    const names = p.invitees.map(i => i.user?.name ?? i.name).join(", ");
    const meetingData = { title: p.title, meetingDate: slot.startAt, location };
    let meetingId = p.meetingId;
    if (meetingId && (await prisma.meeting.count({ where: { id: meetingId, productionId: p.productionId } }))) await prisma.meeting.update({ where: { id: meetingId }, data: meetingData });
    else meetingId = (await prisma.meeting.create({ data: { ...meetingData, productionId: p.productionId, createdByUserId: p.ownerId, attendees: JSON.stringify({ contactIds: [], extra: names }) } })).id;
    const eventData = { title: p.title, type: "Meeting", startAt: slot.startAt, endAt: end, location, notes: "From a meeting poll" };
    let eventId = p.eventId;
    if (eventId && (await prisma.event.count({ where: { id: eventId, productionId: p.productionId } }))) await prisma.event.update({ where: { id: eventId }, data: eventData });
    else eventId = (await prisma.event.create({ data: { ...eventData, productionId: p.productionId } })).id;
    if (meetingId !== p.meetingId || eventId !== p.eventId) await prisma.meetingPoll.update({ where: { id: p.id }, data: { meetingId, eventId } });
    return;
  }
  // Called off
  if (p.eventId) await prisma.event.deleteMany({ where: { id: p.eventId, productionId: p.productionId } });
  if (p.meetingId) {
    const m = await prisma.meeting.findUnique({ where: { id: p.meetingId }, select: { agenda: true, minutes: true, transcript: true, _count: { select: { tasks: true } } } });
    if (m && !m.agenda?.trim() && !m.minutes?.trim() && !m.transcript?.trim() && m._count.tasks === 0) await prisma.meeting.delete({ where: { id: p.meetingId } });
  }
  if (p.eventId || p.meetingId) await prisma.meetingPoll.update({ where: { id: p.id }, data: { meetingId: null, eventId: null } });
}
