// One meeting poll (Dec 2026). GET: the results grid (organiser, Hub people invited, admins).
// PATCH (organiser or admin): pick the time, reopen, cancel, turn the link on or off, change when
// voting closes. DELETE (organiser or admin): the poll, its votes and its link go.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { askViewer } from "@/lib/askData";
import { notify } from "@/lib/clientPortal";
import { canRunPoll, canSeePoll, loadPoll, pollResults } from "@/lib/meetingPolls";
import { slotText } from "@/lib/meetingPollsCore";

export const dynamic = "force-dynamic";

async function find(params: Promise<{ id: string }>) {
  const v = await askViewer();
  if (!v) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await loadPoll({ id }) : null;
  if (!p || !canSeePoll(p, v)) return { error: NextResponse.json({ error: "Poll not found" }, { status: 404 }) };
  return { v, p };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  return NextResponse.json(pollResults(f.p, f.v));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  const { v, p } = f;
  if (!canRunPoll(p, v)) return NextResponse.json({ error: "Only the organiser can change this poll" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (b.action === "confirm") {
    const slot = p.slots.find(s => s.id === Number(b.slotId));
    if (!slot) return NextResponse.json({ error: "Pick one of the poll's times" }, { status: 400 });
    if (p.status === "cancelled") return NextResponse.json({ error: "This poll was cancelled" }, { status: 409 });
    data.status = "confirmed"; data.confirmedSlotId = slot.id;
    const others = p.invitees.map(i => i.userId).filter(id => id && id !== v.userId);
    await notify(others, { kind: "meeting_poll", title: `Time chosen: ${p.title}`, body: slotText(slot.startAt, p.lengthMins), link: `/meeting-polls/${p.id}` }).catch(() => null);
  } else if (b.action === "reopen") {
    data.status = "open"; data.confirmedSlotId = null;
  } else if (b.action === "cancel") {
    data.status = "cancelled"; data.confirmedSlotId = null;
  }
  if (typeof b.linkOn === "boolean") data.linkOn = b.linkOn;
  if (b.closesAt === null || b.closesAt === "") data.closesAt = null;
  else if (typeof b.closesAt === "string") {
    const d = new Date(b.closesAt);
    if (isNaN(d.getTime())) return NextResponse.json({ error: "That closing time isn't a date" }, { status: 400 });
    data.closesAt = d;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  await prisma.meetingPoll.update({ where: { id: p.id }, data });
  return NextResponse.json(pollResults((await loadPoll({ id: p.id }))!, v));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  if (!canRunPoll(f.p, f.v)) return NextResponse.json({ error: "Only the organiser can delete this poll" }, { status: 403 });
  await prisma.meetingPoll.delete({ where: { id: f.p.id } });
  return NextResponse.json({ ok: true });
}
