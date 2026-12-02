import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  const data: Record<string, unknown> = {};
  if (body.status !== undefined) {
    data.status = body.status;
    if (body.status === "resolved" || body.status === "closed") data.resolvedAt = new Date();
    else data.resolvedAt = null;
  }
  if (body.priority !== undefined) data.priority = body.priority;
  if (body.assignedToUserId !== undefined) data.assignedToUserId = body.assignedToUserId ? Number(body.assignedToUserId) : null;

  const before = await prisma.helpTicket.findUnique({ where: { id: Number(id) }, select: { status: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ticket = await prisma.helpTicket.update({
    where: { id: Number(id) },
    data,
    include: {
      createdByUser: { select: { id: true, name: true, role: true } },
      assignedToUser: { select: { id: true, name: true } },
    },
  });
  // Moved to resolved: tell whoever raised it (not the admin resolving their own ticket)
  const me = Number((session.user as { id?: string }).id);
  const by = ticket.createdByUser;
  if (ticket.status === "resolved" && before.status !== "resolved" && by && by.id !== me) {
    await notify([by.id], { title: `Your help desk ticket #${ticket.id} is resolved`, body: ticket.title, link: "/helpdesk", kind: by.role === "client" ? "ticket_resolved_client" : "ticket_resolved" })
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
