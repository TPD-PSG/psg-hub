// Storage, stage 4 (9 Dec 2026): a client login sees the photos of their own items.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { clientViewer } from "@/lib/clientPortal";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await clientViewer();
  if ("error" in v) return v.error;
  const id = (await params).id;
  const p = /^\d+$/.test(id) ? await prisma.storageItemPhoto.findUnique({ where: { id: Number(id) }, select: { fileKey: true, data: true, mime: true, name: true, item: { select: { booking: { select: { clientId: true } } } } } }) : null;
  if (!p || p.item.booking.clientId !== v.clientId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(p.fileKey, p.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(p.mime, p.name, { "Cache-Control": "private, max-age=3600" }) });
}
