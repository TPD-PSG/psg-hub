// Meeting polls (Dec 2026), server side. PSG staff make polls; the people invited vote in the Hub
// (tied to their account) or on the no-login link /p/<code> (name typed, a key kept in their
// browser so they can change their answers). Only the organiser, the Hub people invited and admins
// see a poll in the Hub; the link shows only that poll.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { bestSlot, isExpired, sameName, scoreSlots, votingState, type Answer } from "./meetingPollsCore.ts";

export const newPollCode = () => crypto.randomBytes(24).toString("base64url");

export const POLL_INCLUDE = {
  owner: { select: { id: true, name: true } },
  production: { select: { id: true, name: true } },
  slots: { orderBy: { startAt: "asc" as const } },
  invitees: { orderBy: { id: "asc" as const }, include: { user: { select: { id: true, name: true, email: true } } } },
  votes: true,
} as const;
export type PollRow = NonNullable<Awaited<ReturnType<typeof loadPoll>>>;

export const loadPoll = (where: { id: number } | { code: string }) => prisma.meetingPoll.findUnique({ where, include: POLL_INCLUDE });

export function canSeePoll(p: { ownerId: number; invitees: { userId: number | null }[] }, me: { userId: number; role: string }) {
  return me.role === "admin" || p.ownerId === me.userId || p.invitees.some(i => i.userId === me.userId);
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
      confirmedSlotId: p.confirmedSlotId, createdAt: p.createdAt.toISOString(), owner: p.owner, production: p.production,
    },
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
    title: p.title, organiser: p.owner.name, production: p.production?.name ?? null,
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
