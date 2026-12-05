// Meeting polls (Dec 2026), server side. PSG staff make polls; the people invited vote in the Hub
// (tied to their account) or on the no-login link /p/<code> (name typed, a key kept in their
// browser so they can change their answers). Only the organiser, the Hub people invited and admins
// see a poll in the Hub; the link shows only that poll.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { linksReady } from "@/lib/onlineMeetings";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { showWhere, type AskViewer } from "@/lib/askData";
import { LENGTHS, STARTER_TEMPLATES, bestSlot, cleanName, cleanTemplateInvitees, isWhere, daySpan, isExpired, lengthText, pollEmailHtml, pollIcs, sameName, scoreSlots, slotText, votingState, whereLine, type Answer, type BusyItem } from "./meetingPollsCore.ts";
import { notify } from "@/lib/clientPortal";

export const newPollCode = () => crypto.randomBytes(24).toString("base64url");

export const POLL_INCLUDE = {
  owner: { select: { id: true, name: true, email: true, deactivatedAt: true } },
  production: { select: { id: true, name: true, logoUrl: true } },
  slots: { orderBy: { startAt: "asc" as const } },
  invitees: { orderBy: { id: "asc" as const }, include: { user: { select: { id: true, name: true, email: true, deactivatedAt: true } } } },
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

/** A link voter is an outside invitee if their emails match; by name only when the invitee has no email
 *  (round 4 audit: typing someone else's name mustn't count as them). */
const isSamePerson = (v: { name: string; email: string | null }, i: { name: string; email: string | null }) =>
  i.email?.trim() ? !!v.email && v.email.toLowerCase() === i.email.trim().toLowerCase() : sameName(v.name, i.name);

/** The link voters the organiser ticked to get the confirmed invite (round 4 audit). */
export function linkInviteKeys(p: { linkInvites?: string | null }): Set<string> {
  try { const a = JSON.parse(p.linkInvites ?? "[]"); return new Set(Array.isArray(a) ? a.filter((k): k is string => typeof k === "string" && k.startsWith("k:")) : []); } catch { return new Set(); }
}

/** Which vote keys count as each must-attend person: their Hub key, and (outside people) any link vote under their name. */
function mustKeys(p: PollRow) {
  const linkVoters = new Map<string, { name: string; email: string | null }>();
  for (const v of p.votes) if (v.voterKey.startsWith("k:")) linkVoters.set(v.voterKey, { name: v.name, email: v.email });
  return p.invitees.filter(i => i.mustAttend).map(i => ({
    inviteeId: i.id,
    voterKeys: [...(i.userId ? [`u:${i.userId}`] : []), ...[...linkVoters].filter(([, v]) => isSamePerson(v, i)).map(([k]) => k)],
  }));
}

/** The results grid: one row per person (voted or not), each time's totals and rank, and the best time. */
export function pollResults(p: PollRow, me: { userId: number; role: string }) {
  const must = mustKeys(p);
  const scores = scoreSlots(p.slots, p.votes, must);
  const best = bestSlot(scores);
  // People who voted, by key, with their answers
  const rows = new Map<string, { key: string; name: string; email: string | null; userId: number | null; inviteeId: number | null; must: boolean; voted: boolean; answers: Record<number, Answer>; invite?: boolean }>();
  // Emails typed on the link only go to whoever runs the poll
  const showEmails = canRunPoll(p, me);
  const ticked = linkInviteKeys(p);
  for (const v of p.votes) {
    const r = rows.get(v.voterKey) ?? { key: v.voterKey, name: v.name, email: showEmails && v.voterKey.startsWith("k:") ? v.email : null, userId: v.userId, inviteeId: null, must: false, voted: true, answers: {}, ...(showEmails && v.voterKey.startsWith("k:") && v.email ? { invite: ticked.has(v.voterKey) } : {}) };
    r.answers[v.slotId] = v.answer as Answer;
    rows.set(v.voterKey, r);
  }
  // Tie each invitee to their votes (Hub people by account, outside people by name), or show them as not voted yet
  for (const i of p.invitees) {
    const name = i.user?.name ?? i.name;
    const key = i.userId ? `u:${i.userId}` : [...rows.values()].find(r => r.inviteeId == null && r.key.startsWith("k:") && isSamePerson({ name: r.name, email: p.votes.find(v => v.voterKey === r.key)?.email ?? null }, i))?.key;
    const r = key ? rows.get(key) : undefined;
    if (r) { r.inviteeId = i.id; r.must = i.mustAttend; r.name = name; delete r.invite; } // invited already: gets it anyway
    else rows.set(`i:${i.id}`, { key: `i:${i.id}`, name, email: null, userId: i.userId, inviteeId: i.id, must: i.mustAttend, voted: false, answers: {} });
  }
  const people = [...rows.values()].sort((a, b) => Number(b.must) - Number(a.must) || Number(b.voted) - Number(a.voted) || a.name.localeCompare(b.name));
  const invitedHub = p.invitees.some(i => i.userId === me.userId);
  return {
    poll: {
      id: p.id, code: p.code, title: p.title, lengthMins: p.lengthMins, whereKind: p.whereKind, whereText: p.whereText, note: p.note,
      closesAt: p.closesAt?.toISOString() ?? null, ifNeedBe: p.ifNeedBe, showVotes: p.showVotes, linkOn: p.linkOn, status: p.status,
      confirmedSlotId: p.confirmedSlotId, createdAt: p.createdAt.toISOString(), owner: { id: p.owner.id, name: p.owner.name }, production: p.production ? { id: p.production.id, name: p.production.name } : null, meetingId: p.meetingId,
      videoLink: p.videoLink, confirmedAt: p.confirmedAt?.toISOString() ?? null, onlineProvider: p.onlineProvider,
    },
    // Who the invite goes to (names only): the organiser can see who'll get an email and who won't
    ...(canRunPoll(p, me) ? { invite: inviteSummary(p), autoLinks: linksReady() } : {}),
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
  const myEmail = voterKey ? p.votes.find(v => v.voterKey === `k:${voterKey}`)?.email ?? null : null;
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
    mine: mine ? { name: mine.name, email: myEmail, answers: mine.answers } : null,
    voting: votingState(p, new Date(), true),
  };
}

/** Save one person's answers for a poll: every time answered replaces what they said before. */
export async function saveVotes(pollId: number, voterKey: string, name: string, userId: number | null, answers: Map<number, Answer>, email: string | null = null) {
  await prisma.$transaction([
    prisma.meetingPollVote.deleteMany({ where: { pollId, voterKey } }),
    prisma.meetingPollVote.createMany({ data: [...answers].map(([slotId, answer]) => ({ pollId, slotId, voterKey, name, email, userId, answer })) }),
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

/** Everyone the invite email goes to: the organiser and everyone invited who has an email, once each. */
export function inviteRecipients(p: PollRow) {
  const out = new Map<string, { name: string; email: string; userId: number | null }>();
  const add = (name: string, email: string | null | undefined, userId: number | null, gone?: Date | null) => {
    const e = email?.trim().toLowerCase();
    if (gone) return; // people who've left PSG aren't sent it
    if (e && !out.has(e)) out.set(e, { name, email: e, userId });
  };
  // Stage 5: a Teams meeting the Hub made is already in its host's Outlook calendar, so they don't need the invite too
  const hostHasIt = p.onlineProvider === "teams" && !!p.onlineHost && p.onlineHost.toLowerCase() === p.owner.email?.trim().toLowerCase();
  if (!hostHasIt) add(p.owner.name, p.owner.email, p.owner.id, p.owner.deactivatedAt);
  for (const i of p.invitees) add(i.user?.name ?? i.name, i.user?.email ?? i.email, i.userId, i.user?.deactivatedAt);
  // People who answered on the link with their email: only those the organiser ticked (round 4 audit),
  // and not if they said No to the chosen time
  const ticked = linkInviteKeys(p);
  const seen = new Set<string>();
  for (const v of p.votes) {
    if (!v.voterKey.startsWith("k:") || !v.email || seen.has(v.voterKey) || !ticked.has(v.voterKey)) continue;
    seen.add(v.voterKey);
    const said = p.votes.find(x => x.voterKey === v.voterKey && x.slotId === p.confirmedSlotId)?.answer;
    if (said !== "no") add(v.name, v.email, null);
  }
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
  return pollIcs({ id: p.id, seq: p.inviteSeq, title: p.production ? `${p.title} · ${p.production.name}` : p.title, start: slot.startAt, lengthMins: p.lengthMins, location, description: desc, url: `${ORIGIN()}/meeting-polls/${p.id}`, cancel,
    organiser: p.owner.email ? { name: p.owner.name, email: p.owner.email } : null, attendees: cancel ? inviteRecipients(p).map(r => ({ name: r.name, email: r.email })) : [] });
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
    const html = pollEmailHtml({
      origin: ORIGIN(), firstName: r.name.split(/\s+/)[0], tone: kind === "cancelled" ? "cancelled" : "normal",
      label: kind === "cancelled" ? "Meeting cancelled" : kind === "updated" ? "Meeting updated" : "Meeting confirmed",
      line, title: p.title, rows, note: kind !== "cancelled" ? p.note : null,
      button: link && kind !== "cancelled" ? { href: link, text: "Join the meeting" } : null,
      footer: `Sent from the PSG Hub by ${p.owner.name}.`,
    });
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

// ── Stage 4: busy times ─────────────────────────────────────────────────────

/**
 * What the Hub knows each person is doing between two moments: holidays and leave (pending ones as
 * "maybe"), staff bookings on shows (whole days), the schedule of shows they're on the team of, and
 * other confirmed meeting polls they're in. Leave shows only as "Away", never its kind or note.
 */
export async function busyFor(userIds: number[], from: Date, to: Date, exceptPollId?: number, viewer?: AskViewer): Promise<BusyItem[]> {
  const ids = [...new Set(userIds)].slice(0, 80);
  if (!ids.length) return [];
  // Round 4 audit: shows the person asking can't open are just "Busy", and other people's meetings just "Meeting"
  const canSee = viewer ? new Set((await prisma.production.findMany({ where: showWhere(viewer, null), select: { id: true } })).map(p => p.id)) : null;
  const showName = (id: number, text: string) => (!canSee || canSee.has(id) ? text : "Busy");
  const names = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  const out: BusyItem[] = [];
  const dayFrom = new Date(from.getTime() - 86_400_000), dayTo = new Date(to.getTime() + 86_400_000);

  const leave = await prisma.leaveRequest.findMany({ where: { userId: { in: ids }, status: { in: ["approved", "pending"] }, startDate: { lte: dayTo }, endDate: { gte: dayFrom } }, select: { userId: true, startDate: true, endDate: true, startHalf: true, endHalf: true, status: true } });
  for (const l of leave) out.push({ userId: l.userId, name: names.get(l.userId) ?? "", ...daySpan(l.startDate, l.endDate, l.startHalf, l.endHalf), what: "Away", ...(l.status === "pending" ? { maybe: true } : {}) });

  const booked = await prisma.staffAssignment.findMany({ where: { userId: { in: ids }, startDate: { lte: dayTo }, endDate: { gte: dayFrom } }, select: { userId: true, startDate: true, endDate: true, activityType: true, productionId: true, production: { select: { name: true } } } });
  for (const b of booked) out.push({ userId: b.userId, name: names.get(b.userId) ?? "", ...daySpan(b.startDate, b.endDate), what: showName(b.productionId, b.production.name + (b.activityType ? `: ${b.activityType}` : "")) });

  const team = await prisma.productionTeam.findMany({ where: { userId: { in: ids } }, select: { userId: true, productionId: true } });
  const pids = [...new Set(team.map(t => t.productionId))];
  if (pids.length) {
    const events = await prisma.event.findMany({ where: { productionId: { in: pids }, startAt: { lt: to }, endAt: { gt: from } }, select: { productionId: true, title: true, startAt: true, endAt: true, production: { select: { name: true } } } });
    for (const e of events) for (const t of team.filter(t => t.productionId === e.productionId)) out.push({ userId: t.userId, name: names.get(t.userId) ?? "", start: e.startAt.toISOString(), end: e.endAt.toISOString(), what: showName(e.productionId, `${e.production.name}: ${e.title}`) });
  }

  const polls = await prisma.meetingPoll.findMany({ where: { status: "confirmed", ...(exceptPollId ? { id: { not: exceptPollId } } : {}), OR: [{ ownerId: { in: ids } }, { invitees: { some: { userId: { in: ids } } } }] }, select: { title: true, lengthMins: true, ownerId: true, confirmedSlotId: true, slots: { select: { id: true, startAt: true } }, invitees: { select: { userId: true } } } });
  for (const p of polls) {
    const slot = p.slots.find(s => s.id === p.confirmedSlotId);
    if (!slot || slot.startAt >= to || slot.startAt.getTime() + p.lengthMins * 60_000 <= from.getTime()) continue;
    const who = new Set([p.ownerId, ...p.invitees.map(i => i.userId).filter((x): x is number => !!x)].filter(id => ids.includes(id)));
    const inIt = !viewer || viewer.role === "admin" || p.ownerId === viewer.userId || p.invitees.some(i => i.userId === viewer.userId);
    for (const userId of who) out.push({ userId, name: names.get(userId) ?? "", start: slot.startAt.toISOString(), end: new Date(slot.startAt.getTime() + p.lengthMins * 60_000).toISOString(), what: inIt ? `Meeting: ${p.title}` : "Meeting" });
  }
  return out.filter(i => new Date(i.start) < to && new Date(i.end) > from);
}

// ── Stage 4: reminders ──────────────────────────────────────────────────────

export type RemindResult = { hub: number; emailed: number; failed: number; noEmail: string[]; mailOn: boolean; already?: boolean };

/** Nudge everyone invited who hasn't voted: Hub people in the Hub, others by email with the link. */
export async function remindNonVoters(p: PollRow): Promise<RemindResult> {
  const voted = new Set(p.votes.map(v => v.voterKey));
  const linkNames = [...new Map(p.votes.filter(v => v.voterKey.startsWith("k:")).map(v => [v.voterKey, v.name])).values()];
  const waiting = p.invitees.filter(i => !i.user?.deactivatedAt).filter(i => i.userId ? !voted.has(`u:${i.userId}`) : !linkNames.some(n => sameName(n, i.name)));
  const res: RemindResult = { hub: 0, emailed: 0, failed: 0, noEmail: [], mailOn: mailConfigured() };
  // Claim the reminder first: two at once (a click and the daily run) send only one (round 4 audit)
  const claimed = await prisma.meetingPoll.updateMany({ where: { id: p.id, remindedAt: p.remindedAt ?? null }, data: { remindedAt: new Date() } });
  if (!claimed.count) return { ...res, already: true };
  const closes = p.closesAt ? ` Voting closes ${p.closesAt.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}.` : "";
  const hubIds = waiting.map(i => i.userId).filter((x): x is number => !!x && x !== p.ownerId);
  if (hubIds.length) { await notify(hubIds, { kind: "meeting_poll", title: `Reminder: vote on a time for ${p.title}`, body: `Say which times work for you.${closes}`, link: `/meeting-polls/${p.id}` }).catch(() => null); res.hub = hubIds.length; }
  for (const i of waiting.filter(i => !i.userId)) {
    if (!i.email || !p.linkOn) { res.noEmail.push(i.name); continue; }
    if (!res.mailOn) continue;
    const link = `${ORIGIN()}/p/${p.code}`;
    const html = pollEmailHtml({
      origin: ORIGIN(), firstName: i.name.split(/\s+/)[0], label: "Meeting poll reminder",
      line: `${p.owner.name} is finding a time for this meeting and hasn't had your answers yet.${closes}`,
      title: p.title, rows: p.production ? [["For", p.production.name], ["Organiser", p.owner.name]] : [["Organiser", p.owner.name]],
      button: { href: link, text: "Say which times work" }, footer: "No login needed. Sent from the PSG Hub.",
    });
    try { await sendEmail({ to: i.email, subject: `Reminder: when can you make ${p.title}?`, html }); res.emailed++; }
    catch (e) { res.failed++; console.error("[meeting polls] reminder", e instanceof Error ? e.message : e); }
  }
  return res;
}

// ── Stage 4: templates ──────────────────────────────────────────────────────

/** The three starters (Toby's list), made once; admins can then edit or delete them. */
export async function ensureStarterTemplates() {
  const key = "meetingPollStartersMade";
  if (await prisma.setting.findUnique({ where: { key } })) return;
  await prisma.$transaction([
    prisma.meetingPollTemplate.createMany({ data: STARTER_TEMPLATES.map(t => ({ ownerId: null, title: t.title, lengthMins: t.lengthMins, whereKind: t.whereKind, forProduction: t.forProduction })) }),
    prisma.setting.create({ data: { key, value: new Date().toISOString() } }),
  ]).catch(() => null); // made at the same moment by someone else: fine
}

export const canEditTemplate = (t: { ownerId: number | null }, v: { userId: number; role: string }) => (t.ownerId == null ? v.role === "admin" : t.ownerId === v.userId || v.role === "admin");

export async function templatesFor(v: { userId: number; role: string }) {
  await ensureStarterTemplates();
  const rows = await prisma.meetingPollTemplate.findMany({ where: { OR: [{ ownerId: null }, { ownerId: v.userId }] }, orderBy: [{ ownerId: "asc" }, { title: "asc" }] });
  return rows.map(t => ({ id: t.id, title: t.title, lengthMins: t.lengthMins, whereKind: t.whereKind, whereText: t.whereText, note: t.note, forProduction: t.forProduction,
    invitees: (() => { try { return JSON.parse(t.invitees); } catch { return []; } })(), shared: t.ownerId == null, canEdit: canEditTemplate(t, v) }));
}

/** The fields a template keeps, cleaned (shared with PATCH). */
export function templateData(b: Record<string, unknown>) {
  const title = cleanName(b.title).slice(0, 120);
  return {
    title,
    lengthMins: LENGTHS.includes(Number(b.lengthMins)) ? Number(b.lengthMins) : 60,
    whereKind: isWhere(b.whereKind) ? b.whereKind : "teams",
    whereText: typeof b.whereText === "string" && b.whereText.trim() ? b.whereText.trim().slice(0, 300) : null,
    note: typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null,
    invitees: JSON.stringify(cleanTemplateInvitees(b.invitees)),
    forProduction: b.forProduction === true,
  };
}

