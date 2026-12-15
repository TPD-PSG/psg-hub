// Assets (15 Dec 2026): one photo or receipt on an asset: open it, or delete it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { assetViewer, deleteAssetFile } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = (await params).id;
  const f = /^\d+$/.test(id) ? await prisma.assetFile.findUnique({ where: { id: Number(id) } }) : null;
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(f.fileKey, f.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(f.mime, f.name, { "Cache-Control": "private, max-age=3600" }) });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = (await params).id;
  if (!/^\d+$/.test(id) || !(await deleteAssetFile(Number(id), v))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
