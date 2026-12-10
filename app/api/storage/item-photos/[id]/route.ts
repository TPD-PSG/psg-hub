// Storage, stage 4 (9 Dec 2026): one item photo, for storage staff (clients see theirs at /api/my-storage/photos).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, removeFile } from "@/lib/storage";
import { storageViewer } from "@/lib/storageServer";

const find = (id: string) => (/^\d+$/.test(id) ? prisma.storageItemPhoto.findUnique({ where: { id: Number(id) } }) : null);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const p = await find((await params).id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(p.fileKey, p.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(p.mime, p.name, { "Cache-Control": "private, max-age=3600" }) });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const p = await find((await params).id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.storageItemPhoto.delete({ where: { id: p.id } });
  await removeFile(p.fileKey).catch(() => {});
  return NextResponse.json({ deleted: true });
}
