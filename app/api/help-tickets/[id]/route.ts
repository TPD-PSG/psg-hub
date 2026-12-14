import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { isTicketStatus, REPLY_TARGET_HOURS } from "@/lib/helpdeskCore";

export const dynamic = "force-dynamic"; // admins change it; whoever raised it can add notes

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const me = Number((session.user as { id?: string }).id);

  // Whoever raised it can add a note (14 Dec 2026): the answer to "needs more from you". A ticket that
  // was waiting on them goes back to In progress, and whoever has it is told.
  if (typeof body.note === "string") {
    const note = body.note.trim().slice(0, 4000);
    if (!note) return NextResponse.json({ error: "Write the note first" }, { status: 400 });
    const t = await prisma.helpTicket.findUnique({ where: { id: Number(id) || 0 } });
    if (!t || (t.createdByUserId !== me && role !== "admin")) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const who = session.user?.name ?? session.user?.email ?? "Someone";
    const stamp = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    const updated = await prisma.helpTicket.update({ where: { id: t.id }, data: {
      description: `${t.description ? `${t.description}\n\n` : ""}— ${who}, ${stamp}:\n${note}`.slice(0, 20000),
      ...(t.status === "waiting" && t.createdByUserId === me ? { status: "in_progress" } : {}),
    } });
    if (t.createdByUserId === me && t.assignedToUserId && t.assignedToUserId !== me) {
      await notify([t.assignedToUserId], { title: `Reply on help desk ticket #${t.id}`, body: `${t.title}\n${note.slice(0, 300)}`, link: "/helpdesk", kind: "ticket_resolved" }).catch(() => null);
    }
    return NextResponse.json({ id: updated.id, status: updated.status, description: updated.description });
  }
  if (role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const data: Record<string, unknown> = {};
  if (body.status !== undefined && !isTicketStatus(body.status)) return NextResponse.json({ error: "That isn't a help desk status" }, { status: 400 });
  if (body.priority !== undefined && !(body.priority in REPLY_TARGET_HOURS)) return NextResponse.json({ error: "That isn't a priority" }, { status: 400 });
  if (body.status !== undefined) {
    data.status = body.status;
    if (body.status === "resolved" || body.status === "closed") data.resolvedAt = new Date();
    else data.resolvedAt = null;
  }
  if (body.priority !== undefined) data.priority = body.priority;
  if (body.assignedToUserId !== undefined) data.assignedToUserId = body.assignedToUserId ? Number(body.assignedToUserId) : null;

  const before = await prisma.helpTicket.findUnique({ where: { id: Number(id) }, select: { status: true, firstResponseAt: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // The first reply (14 Dec 2026): moved on from Open, or given to someone, for the first time
  if (!before.firstResponseAt && ((data.status && data.status !== "open") || data.assignedToUserId)) data.firstResponseAt = new Date();
  const ticket = await prisma.helpTicket.update({
    where: { id: Number(id) },
    data,
    include: {
      createdByUser: { select: { id: true, name: true, role: true } },
      assignedToUser: { select: { id: true, name: true } },
    },
  });
  // Moved to resolved: tell whoever raised it (not the admin resolving their own ticket)
  const by = ticket.createdByUser;
  if (ticket.status === "resolved" && before.status !== "resolved" && by && by.id !== me) {
    await notify([by.id], { title: `Your help desk ticket #${ticket.id} is resolved`, body: ticket.title, link: "/helpdesk", kind: by.role === "client" ? "ticket_resolved_client" : "ticket_resolved" })
      .catch(e => console.error("[helpdesk] notify", e instanceof Error ? e.message : e));
  }
  // Waiting on them: they're asked to add what's needed
  if (ticket.status === "waiting" && before.status !== "waiting" && by && by.id !== me) {
    await notify([by.id], { title: `Help desk ticket #${ticket.id} needs more from you`, body: `${ticket.title}\nOpen it on the Help Desk and add a note with what's needed.`, link: "/helpdesk", kind: by.role === "client" ? "ticket_resolved_client" : "ticket_resolved" })
      .catch(e => console.error("[helpdesk] notify", e instanceof Error ? e.message : e));
  }
  const { createdByUser, ...rest } = ticket;
  return NextResponse.json({ ...rest, createdByUser: createdByUser ? { id: createdByUser.id, name: createdByUser.name } : null });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  await prisma.helpTicket.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
