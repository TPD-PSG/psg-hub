// One meeting poll (Dec 2026). GET: the results grid (organiser, Hub people invited, admins).
// PATCH (organiser or admin): pick the time (stage 2: with the meeting link, and the invite and its
// calendar file emailed to everyone), update a confirmed meeting's link or address (re-sent),
// reopen or cancel (a confirmed meeting's cancellation is emailed), turn the link on or off, change
// when voting closes. Stage 5: for Teams and Zoom meetings the Hub can make the link itself
// (makeLink), and moves or deletes that meeting when the time moves or the meeting is off. DELETE (organiser or admin): the poll, its votes and its link go.
import { NextResponse } from "next/server";
import { onlyOne } from "@/lib/onlyOne";
import { prisma } from "@/lib/prisma";
import { askViewer } from "@/lib/askData";
import { notify } from "@/lib/clientPortal";
import { canOpenPoll, canRunPoll, linkInviteKeys, loadPoll, pollResults, sendPollInvites, syncShowMeeting, type InviteResult } from "@/lib/meetingPolls";
import { cleanLink, slotText } from "@/lib/meetingPollsCore";
import { deleteOnline, linksReady, makeOnline, moveOnline, type Provider } from "@/lib/onlineMeetings";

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

// One change to a poll at a time: two confirms at once would make two online meetings and two sets of invites (round 4 audit)
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  return onlyOne(`poll:${id}`, () => patchOnce(req, ctx), () => NextResponse.json({ error: "That poll is being changed already. Try again in a moment." }, { status: 409 }));
}

async function patchOnce(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  const { v, p } = f;
  if (!canRunPoll(p, v)) return NextResponse.json({ error: "Only the organiser can change this poll" }, { status: 403 });
  const b = (await req.json().catch(() => null)) ?? {};
  // Tick or untick a link voter to get the confirmed invite: { linkInvite: { key, on } } (round 4 audit)
  if (b.linkInvite && typeof b.linkInvite === "object") {
    const key = String(b.linkInvite.key ?? "");
    if (!key.startsWith("k:") || !p.votes.some(x => x.voterKey === key && x.email)) return NextResponse.json({ error: "That person didn't leave an email" }, { status: 400 });
    const keys = linkInviteKeys(p);
    if (b.linkInvite.on === true) keys.add(key); else keys.delete(key);
    await prisma.meetingPoll.update({ where: { id: p.id }, data: { linkInvites: JSON.stringify([...keys]) } });
    return NextResponse.json(pollResults((await loadPoll({ id: p.id }))!, v));
  }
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
    if (wasConfirmed && p.confirmedSlotId === slot.id) return NextResponse.json({ error: "That time is already confirmed. Use “or re-send” to send the invite again." }, { status: 409 });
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

  // Stage 5: the Teams or Zoom meeting the Hub makes. A link pasted in by hand always wins.
  let linkError: string | null = null;
  const kind = p.whereKind === "teams" || p.whereKind === "zoom" ? (p.whereKind as Provider) : null;
  const slotAt = (id: unknown) => p.slots.find(s => s.id === Number(id))?.startAt;
  const meetingIn = (start: Date) => ({ title: p.title, start, lengthMins: p.lengthMins, note: p.note, hostEmail: p.owner.email });
  const dropOnline = async () => {
    if (p.onlineProvider && p.onlineId && p.onlineHost) {
      const r = await deleteOnline(p.onlineProvider as Provider, p.onlineId, p.onlineHost);
      if (!r.ok) linkError = `The old ${p.onlineProvider === "teams" ? "Teams" : "Zoom"} meeting couldn't be deleted (${r.error}). Delete it in ${p.onlineProvider === "teams" ? "Outlook" : "Zoom"}.`;
    }
    Object.assign(data, { onlineProvider: null, onlineId: null, onlineHost: null });
  };
  if (send === "confirmed" || send === "updated") {
    const start = (b.action === "confirm" ? slotAt(b.slotId) : slotAt(p.confirmedSlotId))!;
    const pasted = typeof link === "string" && !(p.onlineId && link === p.videoLink);
    if (pasted) { if (p.onlineId) await dropOnline(); }
    else if (p.onlineId && p.onlineProvider && p.onlineHost) {
      delete data.videoLink; // keep the Hub's link
      if (b.action === "confirm") { const r = await moveOnline(p.onlineProvider as Provider, p.onlineId, p.onlineHost, meetingIn(start)); if (!r.ok) linkError = `The ${p.onlineProvider === "teams" ? "Teams" : "Zoom"} meeting couldn't be moved (${r.error}). Change it there, or paste a new link.`; }
    } else if (kind && b.makeLink === true) {
      if (!linksReady()[kind]) linkError = `${kind === "teams" ? "Teams" : "Zoom"} links aren't set up on this Hub yet. Paste a link instead.`;
      else {
        const r = await makeOnline(kind, meetingIn(start));
        if (r.ok) Object.assign(data, { videoLink: r.joinUrl, onlineProvider: kind, onlineId: r.id, onlineHost: r.host });
        else linkError = `The ${kind === "teams" ? "Teams" : "Zoom"} link couldn't be made (${r.error}). The time is set: paste a link with “Change the link”.`;
      }
    }
  }

  let sent: InviteResult | null = null;
  if (send === "cancelled") {
    // Email the cancellation with the meeting as it was, one version on, so calendars drop it
    if (email) sent = await sendPollInvites({ ...p, inviteSeq: p.inviteSeq + 1 }, "cancelled");
    data.inviteSeq = p.inviteSeq + 1;
  }
  if (data.status === "open" || data.status === "cancelled") { if (p.onlineId) { await dropOnline(); data.videoLink = null; } }
  await prisma.meetingPoll.update({ where: { id: p.id }, data });
  let fresh = (await loadPoll({ id: p.id }))!;
  // A show's poll: its meeting and schedule entry follow the confirmed time
  if (fresh.productionId && (send || data.videoLink !== undefined || data.whereText !== undefined)) { await syncShowMeeting(fresh); fresh = (await loadPoll({ id: p.id }))!; }
  if (email && (send === "confirmed" || send === "updated")) sent = await sendPollInvites(fresh, send);
  if (tell) {
    const others = p.invitees.map(i => i.userId).filter(id => id && id !== v.userId);
    await notify(others, { kind: "meeting_poll", title: tell.title, body: tell.body, link: `/meeting-polls/${p.id}` }).catch(() => null);
  }
  return NextResponse.json({ ...pollResults(fresh, v), sent, linkError });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  if (!canRunPoll(f.p, f.v)) return NextResponse.json({ error: "Only the organiser can delete this poll" }, { status: 403 });
  const p = f.p;
  let sent: InviteResult | null = null;
  if (p.status === "confirmed") {
    // A meeting that was set: tell people it's off, and take it out of the show's schedule (round 4 audit)
    sent = await sendPollInvites({ ...p, inviteSeq: p.inviteSeq + 1 }, "cancelled").catch(() => null);
    const slot = p.slots.find(s => s.id === p.confirmedSlotId);
    const others = p.invitees.map(i => i.userId).filter(id => id && id !== f.v.userId);
    await notify(others, { kind: "meeting_poll", title: `Cancelled: ${p.title}`, body: slot ? slotText(slot.startAt, p.lengthMins) : "", link: "/meeting-polls" }).catch(() => null);
  }
  if (p.productionId && (p.meetingId || p.eventId)) await syncShowMeeting({ ...p, status: "cancelled", confirmedSlotId: null }).catch(() => null);
  if (p.onlineProvider && p.onlineId && p.onlineHost) await deleteOnline(p.onlineProvider as Provider, p.onlineId, p.onlineHost);
  await prisma.meetingPoll.delete({ where: { id: p.id } });
  return NextResponse.json({ ok: true, sent });
}
