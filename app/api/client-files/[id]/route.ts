// One client file (13 Dec 2026): opened by PSG staff; deleted by the person who added it, or an admin.
import { NextResponse } from "next/server";
import { fileHeaders } from "@/lib/fileHeaders";
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile } from "@/lib/storage";
import { clientStaff } from "@/lib/clientAccess";

const find = async (params: Promise<{ id: string }>) => prisma.clientFile.findUnique({ where: { id: Number((await params).id) || 0 } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const f = await find(params);
  if (!f) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(f.fileKey, f.data).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(f.mime, f.name, { "Cache-Control": "private, max-age=3600" }) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const f = await find(params);
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (f.uploadedById !== a.userId && a.role !== "admin") return NextResponse.json({ error: "Only the person who added it (or an admin) can delete it" }, { status: 403 });
  await prisma.clientFile.delete({ where: { id: f.id } });
  if (f.fileKey) await removeFile(f.fileKey).catch(() => {});
  return NextResponse.json({ ok: true });
}
