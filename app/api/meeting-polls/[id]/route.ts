// One meeting poll (Dec 2026). GET: the results grid (organiser, Hub people invited, admins).
// PATCH (organiser or admin): pick the time (stage 2: with the meeting link, and the invite and its
// calendar file emailed to everyone), update a confirmed meeting's link or address (re-sent),
// reopen or cancel (a confirmed meeting's cancellation is emailed), turn the link on or off, change
// when voting closes. DELETE (organiser or admin): the poll, its votes and its link go.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { askViewer } from "@/lib/askData";
import { notify } from "@/lib/clientPortal";
import { canOpenPoll, canRunPoll, loadPoll, pollResults, sendPollInvites, syncShowMeeting, type InviteResult } from "@/lib/meetingPolls";
import { cleanLink, slotText } from "@/lib/meetingPollsCore";

export const dynamic = "force-dynamic";

async function find(params: Promise<{ id: string }>) {
  const v = await askViewer();
  if (!v) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await loadPoll({ id }) : null;
  if (!p || !(await canOpenPoll(p, v))) return { error: NextResponse.json({ error: "Poll not found" }, { status: 404 }) };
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
  const wasConfirmed = p.status === "confirmed";
  const email = b.sendInvites !== false;
  let send: "confirmed" | "updated" | "cancelled" | null = null;
  let tell: { title: string; body: string } | null = null;

  // The meeting link (Teams or Zoom) and the address (in person) or number (phone), on confirm or after
  const link = cleanLink(b.videoLink);
  if (link === false) return NextResponse.json({ error: "The meeting link must be a web address starting https://" }, { status: 400 });
  if (b.videoLink !== undefined) data.videoLink = link;
  if (typeof b.whereText === "string") data.whereText = b.whereText.trim().slice(0, 300) || null;

  if (b.action === "confirm") {
    const slot = p.slots.find(s => s.id === Number(b.slotId));
    if (!slot) return NextResponse.json({ error: "Pick one of the poll's times" }, { status: 400 });
    if (p.status === "cancelled") return NextResponse.json({ error: "This poll was cancelled. Reopen it first." }, { status: 409 });
    data.status = "confirmed"; data.confirmedSlotId = slot.id; data.confirmedAt = new Date(); data.inviteSeq = p.inviteSeq + 1;
    send = wasConfirmed ? "updated" : "confirmed";
    tell = { title: `${wasConfirmed ? "New time" : "Time chosen"}: ${p.title}`, body: slotText(slot.startAt, p.lengthMins) };
  } else if (b.action === "update") {
    if (!wasConfirmed) return NextResponse.json({ error: "Pick a time first" }, { status: 409 });
    data.inviteSeq = p.inviteSeq + 1;
    send = "updated";
  } else if (b.action === "reopen" || b.action === "cancel") {
    data.status = b.action === "reopen" ? "open" : "cancelled"; data.confirmedSlotId = null; data.confirmedAt = null;
    if (wasConfirmed) {
      // The meeting that was set is off: the cancellation goes out first, while the poll still has its time
      const slot = p.slots.find(s => s.id === p.confirmedSlotId);
      send = "cancelled";
      tell = { title: `Cancelled: ${p.title}`, body: slot ? `${slotText(slot.startAt, p.lengthMins)}${b.action === "reopen" ? " · voting has reopened" : ""}` : "" };
    }
  }
  if (typeof b.linkOn === "boolean") data.linkOn = b.linkOn;
  if (b.closesAt === null || b.closesAt === "") data.closesAt = null;
  else if (typeof b.closesAt === "string") {
    const d = new Date(b.closesAt);
    if (isNaN(d.getTime())) return NextResponse.json({ error: "That closing time isn't a date" }, { status: 400 });
    data.closesAt = d;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });

  let sent: InviteResult | null = null;
  if (send === "cancelled") {
    // Email the cancellation with the meeting as it was, one version on, so calendars drop it
    if (email) sent = await sendPollInvites({ ...p, inviteSeq: p.inviteSeq + 1 }, "cancelled");
    data.inviteSeq = p.inviteSeq + 1;
  }
  await prisma.meetingPoll.update({ where: { id: p.id }, data });
  let fresh = (await loadPoll({ id: p.id }))!;
  // A show's poll: its meeting and schedule entry follow the confirmed time
  if (fresh.productionId && (send || data.videoLink !== undefined || data.whereText !== undefined)) { await syncShowMeeting(fresh); fresh = (await loadPoll({ id: p.id }))!; }
  if (email && (send === "confirmed" || send === "updated")) sent = await sendPollInvites(fresh, send);
  if (tell) {
    const others = p.invitees.map(i => i.userId).filter(id => id && id !== v.userId);
    await notify(others, { kind: "meeting_poll", title: tell.title, body: tell.body, link: `/meeting-polls/${p.id}` }).catch(() => null);
  }
  return NextResponse.json({ ...pollResults(fresh, v), sent });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  if (!canRunPoll(f.p, f.v)) return NextResponse.json({ error: "Only the organiser can delete this poll" }, { status: 403 });
  await prisma.meetingPoll.delete({ where: { id: f.p.id } });
  return NextResponse.json({ ok: true });
}
