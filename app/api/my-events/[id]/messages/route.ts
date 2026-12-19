// Events stage 4.2: the client messages the event team. The events lead and the team hear.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { allowUse } from "@/lib/rate-limit";
import { clientEvent, clientEventJson, eventClientViewer, eventTeamIds } from "@/lib/eventClient";
import { readMessage } from "@/lib/eventClientCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const c = await eventClientViewer();
  if ("error" in c) return c.error;
  const e = await clientEvent(c, (await params).id);
  if (!e) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!allowUse(`event-client-msg:${c.userId}`, 30, 60 * 60 * 1000)) return NextResponse.json({ error: "Too many messages at once: try again later" }, { status: 429 });
  const m = readMessage(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in m) return NextResponse.json({ error: m.error }, { status: 400 });
  await prisma.eventClientMessage.create({ data: { eventRecordId: e.id, fromClient: true, userId: c.userId, name: c.name, body: m.body } });
  await notify(await eventTeamIds(e.id), { kind: "event_client_update", title: `Message from ${c.name}`, body: m.body.slice(0, 300), link: `/events/${e.id}?section=clientview` });
  return NextResponse.json(await clientEventJson(e.id), { status: 201 });
}
