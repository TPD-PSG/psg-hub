// Holidays and leave (resource planning, Dec 2026). PSG staff only.
// GET ?tab=mine: my leave, my holiday for the year and who approves it.
// GET ?tab=approve: leave waiting for me to decide (with what it clashes with), and what I decided lately.
// GET ?tab=people (admins): everyone's allowance, approver and holiday for the year, and the settings.
// POST: ask for leave (it waits for the approver), or an admin or approver puts it in for someone (approved).
import { onlyOne } from "@/lib/onlyOne";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { leaveFields, isoOf } from "@/lib/leave";
import { ukDay } from "@/lib/dateRules";
import { approversFor, canDecide, leaveSettings, summaries, STAFF_WHERE, tellApprovers, tellOwner, workDuring } from "@/lib/leaveServer";

export const dynamic = "force-dynamic";

const REQ_INCLUDE = { user: { select: { id: true, name: true } }, decidedBy: { select: { name: true } } } as const;
type Row = Awaited<ReturnType<typeof prisma.leaveRequest.findMany<{ include: typeof REQ_INCLUDE }>>>[number];
const out = (r: Row) => ({ ...r, startDate: isoOf(r.startDate), endDate: isoOf(r.endDate) });
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function GET(req: Request) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  const tab = new URL(req.url).searchParams.get("tab") ?? "mine";
  const today = ukDay(new Date()); // the UK date, right just after midnight in summer (round 4 audit)

  if (tab === "approve") {
    // Everyone whose leave I can decide: my named people, and (admins) anyone else's
    const pending = await prisma.leaveRequest.findMany({ where: { status: "pending" }, include: REQ_INCLUDE, orderBy: { startDate: "asc" } });
    const mineToDo: Row[] = [];
    for (const r of pending) if (await canDecide(s, r.userId)) mineToDo.push(r);
    const sums = await summaries([...new Set(mineToDo.map(r => r.userId))]);
    const waiting = await Promise.all(mineToDo.map(async r => ({ ...out(r), summary: sums.map.get(r.userId) ?? null, clashes: await workDuring(r.userId, r.startDate, r.endDate), own: (await approversFor(r.userId)).includes(s.userId) })));
    const since = new Date(Date.now() - 60 * 86_400_000);
    const decided = await prisma.leaveRequest.findMany({ where: { decidedById: s.userId, decidedAt: { gte: since }, userId: { not: s.userId } }, include: REQ_INCLUDE, orderBy: { decidedAt: "desc" }, take: 50 });
    // Who I can put leave in for: everyone (admins) or my named people
    const people = await prisma.user.findMany({ where: { ...STAFF_WHERE, ...(s.role === "admin" ? {} : { leaveApproverId: s.userId }), id: { not: s.userId } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    return NextResponse.json({ waiting, decided: decided.map(out), year: sums.year, people });
  }

  if (tab === "people") {
    if (s.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
    const people = await prisma.user.findMany({ where: STAFF_WHERE, select: { id: true, name: true, email: true, leaveAllowance: true, leaveApproverId: true, homeEntity: { select: { name: true, shortName: true } } }, orderBy: { name: "asc" } });
    const sums = await summaries(people.map(p => p.id));
    return NextResponse.json({ settings: await leaveSettings(), year: sums.year, people: people.map(p => ({ ...p, summary: sums.map.get(p.id) ?? null })) });
  }

  // Mine
  const [me, requests, approvers] = await Promise.all([
    prisma.user.findUnique({ where: { id: s.userId }, select: { id: true, name: true } }),
    prisma.leaveRequest.findMany({ where: { userId: s.userId, endDate: { gte: new Date(Date.now() - 400 * 86_400_000) } }, include: REQ_INCLUDE, orderBy: { startDate: "desc" } }),
    approversFor(s.userId),
  ]);
  const sums = await summaries([s.userId]);
  const named = await prisma.user.findUnique({ where: { id: s.userId }, select: { leaveApprover: { select: { id: true, name: true } } } });
  const approver = named?.leaveApprover && approvers.includes(named.leaveApprover.id) ? named.leaveApprover.name : approvers.length ? "the admins" : null;
  // Do I approve anyone's leave? (shows the To approve tab)
  const approves = s.role === "admin" || (await prisma.user.count({ where: { leaveApproverId: s.userId, ...STAFF_WHERE } })) > 0;
  return NextResponse.json({ me, today, year: sums.year, summary: sums.map.get(s.userId) ?? null, requests: requests.map(out), approver, approves, admin: s.role === "admin" });
}

async function postOnce(req: Request, s: { userId: number } & Exclude<Awaited<ReturnType<typeof requireStaff>>, { error: unknown }>) {
  const b = await req.json().catch(() => ({}));
  const f = leaveFields(b);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const forId = b.userId != null && b.userId !== "" ? Number(b.userId) : s.userId;
  if (!Number.isInteger(forId)) return NextResponse.json({ error: "Pick someone on the PSG staff" }, { status: 400 });
  const forOther = forId !== s.userId;
  if (forOther) {
    const who = await prisma.user.findFirst({ where: { id: forId, ...STAFF_WHERE }, select: { id: true } });
    if (!who) return NextResponse.json({ error: "Pick someone on the PSG staff" }, { status: 400 });
    if (!(await canDecide(s, forId))) return NextResponse.json({ error: "Only their approver or an admin can put in leave for someone" }, { status: 403 });
  }
  // Not twice on the same days
  const overlap = await prisma.leaveRequest.findFirst({ where: { userId: forId, status: { in: ["pending", "approved"] }, startDate: { lte: at(f.data.endDate) }, endDate: { gte: at(f.data.startDate) } } });
  if (overlap) return NextResponse.json({ error: `${forOther ? "They" : "You"} already have leave on some of those days` }, { status: 409 });
  // Approved straight away when an approver puts it in, or when there's nobody to ask
  const approveNow = forOther || (await approversFor(forId)).length === 0;
  const r = await prisma.leaveRequest.create({
    data: { userId: forId, kind: f.data.kind, startDate: at(f.data.startDate), endDate: at(f.data.endDate), startHalf: f.data.startHalf, endHalf: f.data.endHalf, days: f.data.days, note: f.data.note,
      status: approveNow ? "approved" : "pending", ...(approveNow ? { decidedById: s.userId, decidedAt: new Date() } : {}), createdById: forOther ? s.userId : null },
    include: REQ_INCLUDE,
  });
  if (!approveNow) await tellApprovers(r);
  else if (forOther) await tellOwner(r, "approved", (await prisma.user.findUnique({ where: { id: s.userId }, select: { name: true } }))?.name ?? "an admin", "Put in for you");
  const sums = await summaries([forId], f.data.startDate);
  return NextResponse.json({ request: out(r), summary: sums.map.get(forId) ?? null, clashes: await workDuring(forId, r.startDate, r.endDate) }, { status: 201 });
}

// Round 4 audit: a double click can't put the same leave in twice
export async function POST(req: Request) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  return onlyOne(`leave:${s.userId}`, () => postOnce(req, s), () => NextResponse.json({ error: "That leave is already being saved" }, { status: 409 }));
}
