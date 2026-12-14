// One picture on a rider (14 Dec 2026). GET: the picture, for anyone who can open the show's Rider section.
// PATCH { caption }: PSG staff change its caption. DELETE: PSG staff take it off.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { PICTURE_LIMITS } from "@/lib/riderCore";

const isStaff = (role: string) => role === "admin" || role === "member";
const notFound = () => NextResponse.json({ error: "That picture has gone" }, { status: 404 });

async function find(id: string, picId: string) {
  const n = Number(picId);
  if (!Number.isInteger(n) || n <= 0) return null;
  const pic = await prisma.riderPicture.findUnique({ where: { id: n }, select: { id: true, fileKey: true, rider: { select: { productionId: true } } } });
  return pic && pic.rider.productionId === Number(id) ? pic : null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; picId: string }> }) {
  const { id, picId } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  const pic = await find(id, picId);
  if (!pic) return notFound();
  const f = await prisma.riderPicture.findUnique({ where: { id: pic.id }, select: { name: true, mime: true, fileKey: true, data: true } });
  const buf = f ? await loadFile(f.fileKey, f.data) : null;
  if (!buf) return notFound();
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(f!.mime, f!.name, { "Cache-Control": "private, max-age=300" }) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; picId: string }> }) {
  const { id, picId } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (!isStaff(access.role)) return NextResponse.json({ error: "Only PSG staff can change the rider" }, { status: 403 });
  const pic = await find(id, picId);
  if (!pic) return notFound();
  const body = await req.json().catch(() => ({}));
  if (typeof body?.caption !== "string") return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  const caption = body.caption.trim().slice(0, PICTURE_LIMITS.caption);
  await prisma.riderPicture.update({ where: { id: pic.id }, data: { caption } });
  return NextResponse.json({ ok: true, caption });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; picId: string }> }) {
  const { id, picId } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (!isStaff(access.role)) return NextResponse.json({ error: "Only PSG staff can change the rider" }, { status: 403 });
  const pic = await find(id, picId);
  if (!pic) return notFound();
  await prisma.riderPicture.delete({ where: { id: pic.id } });
  await removeFile(pic.fileKey).catch(() => null);
  return NextResponse.json({ deleted: true });
}
