// Events stage 4.2: something shared with the client. GET opens its file; PUT { decision: approved | changes, comment }
// signs it off or asks for changes, { comment } comments, {} marks something for info seen. The team hear.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { notify } from "@/lib/clientPortal";
import { audit } from "@/lib/audit";
import { allowUse } from "@/lib/rate-limit";
import { clientEvent, clientEventJson, eventClientViewer, eventTeamIds } from "@/lib/eventClient";
import { readDecision } from "@/lib/eventClientCore";

type P = { params: Promise<{ id: string; iid: string }> };
async function load(p: P["params"]) {
  const c = await eventClientViewer();
  if ("error" in c) return c;
  const { id, iid } = await p;
  const e = await clientEvent(c, id);
  const item = e ? await prisma.eventClientItem.findFirst({ where: { id: Number(iid) || 0, eventRecordId: e.id } }) : null;
  if (!e || !item) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { c, e, item };
}

export async function GET(_req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const { item } = got;
  const buf = item.fileName && item.fileMime ? await loadFile(item.fileKey, item.fileData).catch(() => null) : null;
  if (!buf) return NextResponse.json({ error: "No file" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(item.fileMime!, item.fileName!) });
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const { c, e, item } = got;
  if (!allowUse(`event-client-item:${c.userId}`, 30, 60 * 60 * 1000)) return NextResponse.json({ error: "Too many at once: try again later" }, { status: 429 });
  if (item.status === "approved" || item.status === "changes") return NextResponse.json({ error: "It's already answered. Message the team if something's changed." }, { status: 400 });
  const d = readDecision(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, item.kind);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  await prisma.eventClientItem.update({ where: { id: item.id }, data: { status: d.status, comment: d.comment, decidedAt: new Date(), decidedBy: c.name } });
  if (item.kind !== "info") {
    const title = d.status === "approved" ? `${c.name} signed off ${item.title}` : d.status === "changes" ? `${c.name} asked for changes to ${item.title}` : `${c.name} commented on ${item.title}`;
    await notify(await eventTeamIds(e.id), { kind: "event_client_update", title, body: d.comment, link: `/events/${e.id}?section=clientview` });
    await audit({ area: "productions", action: `event_client_${d.status}`, targetType: "production", targetId: e.productionId, label: title, productionId: e.productionId });
  }
  return NextResponse.json(await clientEventJson(e.id));
}
