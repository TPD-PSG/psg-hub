// One damage photo: seen and deleted by the rentals space's staff.
import { NextResponse } from "next/server";
import { fileHeaders } from "@/lib/fileHeaders";
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile } from "@/lib/storage";
import { staffForEntity, notFound } from "@/lib/rentalAccess";

const find = async (id: string) => { const n = Number(id); return Number.isInteger(n) ? prisma.rentalPhoto.findUnique({ where: { id: n } }) : null; };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await find((await params).id);
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const buf = await loadFile(p.fileKey, p.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(p.mime, p.name, { "Cache-Control": "private, no-store" }) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await find((await params).id);
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  await prisma.rentalPhoto.delete({ where: { id: p.id } });
  await removeFile(p.fileKey);
  return NextResponse.json({ deleted: true });
}
