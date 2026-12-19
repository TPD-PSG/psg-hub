// Events stage 3.7: the site map on an event's public info page. Public: the page's code is the key, and only a
// switched-on page with its site map published serves it (an image or PDF from the event's documents).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { publicByCode } from "@/lib/eventPublic";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const p = await publicByCode((await params).code);
  if (!p?.map || !p.mapDocId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = await prisma.productionDocument.findFirst({ where: { id: p.mapDocId, productionId: p.productionId }, select: { name: true, mime: true, data: true, fileKey: true } });
  const buf = d ? await loadFile(d.fileKey, d.data).catch(() => null) : null;
  if (!d || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { ...fileHeaders(d.mime, d.name), "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
}
