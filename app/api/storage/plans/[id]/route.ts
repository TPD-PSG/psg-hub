// Storage (10 Dec 2026): a ground plan image behind the site map, for staff with Storage.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { storageViewer } from "@/lib/storageServer";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = (await params).id;
  const p = /^\d+$/.test(id) ? await prisma.storageMapPlan.findUnique({ where: { id: Number(id) } }) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(p.fileKey, p.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(p.mime, p.name, { "Cache-Control": "private, max-age=86400" }) });
}
