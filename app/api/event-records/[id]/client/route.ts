// Events stage 4.2: the event's Client view section. GET: who can log in, what's shared, key dates, messages.
// POST { access: { name, email, kind } } lets someone in (and invites them to a client login if they have none);
// POST { item: { title, kind, note }, file? } shares something to sign off, comment on or read; POST { message }
// writes to the client. PUT { dates } sets the key dates they see.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { notify } from "@/lib/clientPortal";
import { mailConfigured } from "@/lib/mail";
import { inviteExpiry, newInviteToken, sendInviteEmail } from "@/lib/invites";
import { readFundFile } from "@/lib/eventFunds";
import { clientUserIds, saveItemFile, staffClientJson } from "@/lib/eventClient";
import { loadClientView, canEditClientView } from "@/lib/eventClientStaff";
import { readAccess, readDates, readItem, readMessage } from "@/lib/eventClientCore";

type P = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: P) {
  const got = await loadClientView((await params).id, false);
  if ("error" in got) return got.error;
  return NextResponse.json({ ...(await staffClientJson(got.event.id)), canEdit: canEditClientView(got.v.eventsRole) });
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await loadClientView((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const d = readDates(b.dates);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data: { clientDates: d.dates.length ? JSON.stringify(d.dates) : null } });
  return NextResponse.json({ ...(await staffClientJson(got.event.id)), canEdit: true });
}

export async function POST(req: NextRequest, { params }: P) {
  const got = await loadClientView((await params).id, true);
  if ("error" in got) return got.error;
  const eid = got.event.id;
  const link = `/my-events?e=${eid}`;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  let extra: Record<string, unknown> = {};
  if (b.access) {
    const a = readAccess(b.access as Record<string, unknown>);
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
    if ((await prisma.eventClientAccess.count({ where: { eventRecordId: eid } })) >= 30) return NextResponse.json({ error: "That's the most people an event can let in by email" }, { status: 400 });
    const user = await prisma.user.findFirst({ where: { email: a.email }, select: { id: true, role: true } });
    if (user && user.role !== "client") return NextResponse.json({ error: "They have a PSG staff or crew login: add them to the event's team instead" }, { status: 409 });
    await prisma.eventClientAccess.upsert({ where: { eventRecordId_email: { eventRecordId: eid, email: a.email } }, update: { name: a.name, kind: a.kind }, create: { eventRecordId: eid, email: a.email, name: a.name, kind: a.kind, invitedById: got.v.userId } });
    if (user) {
      await notify([user.id], { kind: "event_for_client", title: `You can now see ${got.event.production.name}`, body: "Sign-offs, key dates, your event fund and messages with the team.", link });
      extra = { told: true };
    } else {
      // No login yet: a client login invitation. Their company's if they're the client, none for a venue or planner.
      const bd = got.event.production.bdClient?.id ?? null;
      await prisma.userInvite.updateMany({ where: { email: a.email, usedAt: null }, data: { expiresAt: new Date() } });
      const token = newInviteToken();
      await prisma.userInvite.create({ data: { token, email: a.email, name: a.name, role: "client", clientId: a.kind === "client" ? bd : null, expiresAt: inviteExpiry() } });
      let emailed = false;
      if (mailConfigured()) { try { await sendInviteEmail(a.name, a.email, token); emailed = true; } catch (e) { console.error("[event client invite]", e instanceof Error ? e.message : e); } }
      extra = { invite: `/invite/${token}`, emailed };
    }
  } else if (b.item) {
    const it = readItem(b.item as Record<string, unknown>);
    if ("error" in it) return NextResponse.json({ error: it.error }, { status: 400 });
    const f = readFundFile(b.file);
    if (f && "error" in f) return NextResponse.json({ error: f.error.replace("Invoices and receipts need", "Files need") }, { status: 400 });
    if ((await prisma.eventClientItem.count({ where: { eventRecordId: eid } })) >= 200) return NextResponse.json({ error: "That's the most an event can share" }, { status: 400 });
    await prisma.eventClientItem.create({ data: { eventRecordId: eid, ...it, ...(f ? await saveItemFile(f) : {}), sharedById: got.v.userId } });
    const verb = it.kind === "signoff" ? "to sign off" : it.kind === "comment" ? "to comment on" : "for you";
    await notify(await clientUserIds(eid), { kind: "event_for_client", title: `${it.title}: ${verb}`, body: got.event.production.name, link });
  } else if (b.message) {
    const m = readMessage(b.message as Record<string, unknown>);
    if ("error" in m) return NextResponse.json({ error: m.error }, { status: 400 });
    const me = (await auth())?.user?.name ?? "PSG";
    await prisma.eventClientMessage.create({ data: { eventRecordId: eid, fromClient: false, userId: got.v.userId, name: me, body: m.body } });
    await notify(await clientUserIds(eid), { kind: "event_for_client", title: `Message from ${me}`, body: m.body.slice(0, 300), link });
  } else return NextResponse.json({ error: "Let someone in, share something, or write a message" }, { status: 400 });
  return NextResponse.json({ ...(await staffClientJson(eid)), canEdit: true, ...extra }, { status: 201 });
}
