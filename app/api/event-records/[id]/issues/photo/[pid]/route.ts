// Events stage 3.3: a live issue's photo, for whoever sees the event's "Run sheets and on the day".
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const p = await params;
  const got = await requireEvent(p.id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "onday", await eventsRules())) return NextResponse.json({ error: "Not for your role" }, { status: 403 });
  const ph = await prisma.eventIssuePhoto.findFirst({ where: { id: Number(p.pid) || 0, issue: { eventRecordId: got.event.id } }, select: { name: true, mime: true, fileKey: true, data: true } });
  const buf = ph ? await loadFile(ph.fileKey, ph.data) : null;
  if (!ph || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(ph.mime, ph.name) });
}
