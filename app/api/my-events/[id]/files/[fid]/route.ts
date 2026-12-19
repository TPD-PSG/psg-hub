// Events stage 4.2: an invoice or receipt behind a payment from the client's fund, for the client.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { clientEvent, eventClientViewer } from "@/lib/eventClient";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; fid: string }> }) {
  const c = await eventClientViewer();
  if ("error" in c) return c.error;
  const { id, fid } = await params;
  const e = await clientEvent(c, id);
  const f = e ? await prisma.eventFundFile.findFirst({ where: { id: Number(fid) || 0, payment: { eventRecordId: e.id, status: { not: "rejected" } } } }) : null;
  const buf = f ? await loadFile(f.fileKey, f.data).catch(() => null) : null;
  if (!f || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(f.mime, f.name) });
}
