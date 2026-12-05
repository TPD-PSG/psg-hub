// Meeting polls (Dec 2026). GET: the polls I run or am invited to (admins: all), plus, for PSG
// staff, the shows and people to pick from. POST (staff): make a poll and get its voting link.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { askViewer, showWhere } from "@/lib/askData";
import { notify } from "@/lib/clientPortal";
import { newPollCode, templatesFor } from "@/lib/meetingPolls";
import { LENGTHS, MAX_INVITEES, cleanName, cleanSlots, isWhere, scoreSlots, bestSlot } from "@/lib/meetingPollsCore";

export const dynamic = "force-dynamic";
const isStaff = (role: string) => role === "admin" || role === "member";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: Request) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // ?productionId=: that show's polls, for PSG staff who can see the show (its Polls tab)
  const pid = Number(new URL(req.url).searchParams.get("productionId"));
  let where: Record<string, unknown> = v.role === "admin" ? {} : { OR: [{ ownerId: v.userId }, { invitees: { some: { userId: v.userId } } }] };
  if (pid) {
    if (!isStaff(v.role) || !(await prisma.production.count({ where: { id: pid, ...showWhere(v, null) } }))) return NextResponse.json({ error: "Production not found" }, { status: 404 });
    where = { productionId: pid };
  }
  const rows = await prisma.meetingPoll.findMany({
    where, orderBy: { createdAt: "desc" }, take: 200,
    include: { owner: { select: { name: true } }, production: { select: { id: true, name: true } }, slots: { select: { id: true, startAt: true }, orderBy: { startAt: "asc" } }, invitees: { select: { userId: true, mustAttend: true } }, votes: { select: { slotId: true, voterKey: true, answer: true } } },
  });
  const polls = rows.map(p => {
    const voters = new Set(p.votes.map(x => x.voterKey));
    const best = bestSlot(scoreSlots(p.slots, p.votes, p.invitees.filter(i => i.mustAttend && i.userId).map(i => ({ voterKeys: [`u:${i.userId}`] }))));
    const chosen = p.slots.find(s => s.id === (p.confirmedSlotId ?? best?.slotId));
    return {
      id: p.id, title: p.title, owner: p.owner.name, mine: p.ownerId === v.userId, production: p.production, status: p.status,
      invited: p.invitees.length, votes: voters.size, iVoted: voters.has(`u:${v.userId}`), lengthMins: p.lengthMins,
      when: chosen?.startAt.toISOString() ?? null, whenIs: p.confirmedSlotId ? "chosen" : best ? "best" : null,
      first: p.slots[0]?.startAt.toISOString() ?? null, last: p.slots.at(-1)?.startAt.toISOString() ?? null, closesAt: p.closesAt?.toISOString() ?? null,
    };
  });
  if (!isStaff(v.role)) return NextResponse.json({ polls, canCreate: false });
  if (pid) return NextResponse.json({ polls, canCreate: true });
  const productions = await prisma.production.findMany({ where: showWhere(v, false), select: { id: true, name: true }, orderBy: { name: "asc" }, take: 500 });
  const people = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member", "freelancer"] } }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } });
  return NextResponse.json({ polls, canCreate: true, productions, people, templates: await templatesFor(v), me: v.userId, admin: v.role === "admin" });
}

export async function POST(req: Request) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaff(v.role)) return NextResponse.json({ error: "Only PSG staff can make meeting polls" }, { status: 403 });
  const b = (await req.json().catch(() => null)) ?? {};
  const title = cleanName(typeof b.title === "string" ? b.title : "").slice(0, 120);
  if (!title) return NextResponse.json({ error: "Give the meeting a name" }, { status: 400 });
  const lengthMins = LENGTHS.includes(Number(b.lengthMins)) ? Number(b.lengthMins) : 60;
  const whereKind = isWhere(b.whereKind) ? b.whereKind : "teams";
  const slots = cleanSlots(b.slots).filter(d => d.getTime() > Date.now() - 86_400_000);
  if (slots.length < 1) return NextResponse.json({ error: "Pick at least one time" }, { status: 400 });

  // The show, if it's for one: only one the organiser can see
  let productionId: number | null = null;
  if (b.productionId != null && b.productionId !== "") {
    const id = Number(b.productionId);
    const ok = Number.isInteger(id) && (await prisma.production.count({ where: { id, ...showWhere(v, null) } })) > 0;
    if (!ok) return NextResponse.json({ error: "Pick one of your productions" }, { status: 400 });
    productionId = id;
  }

  // Who's invited: Hub people by account, anyone else by name (and email, kept for stage 2's invitations)
  const raw: unknown[] = Array.isArray(b.invitees) ? b.invitees.slice(0, MAX_INVITEES) : [];
  const userIds = raw.map(i => Number((i as { userId?: unknown })?.userId)).filter(n => Number.isInteger(n) && n > 0);
  const users = new Map((await prisma.user.findMany({ where: { id: { in: userIds }, deactivatedAt: null }, select: { id: true, name: true } })).map(u => [u.id, u]));
  const invitees: { userId: number | null; name: string; email: string | null; mustAttend: boolean }[] = [];
  for (const r of raw) {
    const i = (r ?? {}) as { userId?: unknown; name?: unknown; email?: unknown; mustAttend?: unknown };
    const u = users.get(Number(i.userId));
    if (u) { if (!invitees.some(x => x.userId === u.id)) invitees.push({ userId: u.id, name: u.name, email: null, mustAttend: i.mustAttend === true }); continue; }
    const name = cleanName(i.name);
    if (!name) continue;
    const email = typeof i.email === "string" && EMAIL_RE.test(i.email.trim()) ? i.email.trim().slice(0, 200) : null;
    invitees.push({ userId: null, name, email, mustAttend: i.mustAttend === true });
  }

  const closesAt = typeof b.closesAt === "string" && b.closesAt ? new Date(b.closesAt) : null;
  const poll = await prisma.meetingPoll.create({
    data: {
      code: newPollCode(), title, ownerId: v.userId, productionId, lengthMins, whereKind,
      whereText: typeof b.whereText === "string" && b.whereText.trim() ? b.whereText.trim().slice(0, 300) : null,
      note: typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null,
      closesAt: closesAt && !isNaN(closesAt.getTime()) ? closesAt : null,
      ifNeedBe: b.ifNeedBe !== false, showVotes: b.showVotes !== false, autoRemind: b.autoRemind !== false,
      slots: { create: slots.map(startAt => ({ startAt })) },
      invitees: { create: invitees },
    },
  });
  // Hub people invited hear about it in the Hub (as they've chosen); the organiser shares the link with everyone else
  await notify(invitees.map(i => i.userId).filter(id => id !== v.userId), { kind: "meeting_poll", title: `Vote on a time: ${title}`, body: "Say which times work for you.", link: `/meeting-polls/${poll.id}` }).catch(() => null);
  return NextResponse.json({ id: poll.id, code: poll.code }, { status: 201 });
}
