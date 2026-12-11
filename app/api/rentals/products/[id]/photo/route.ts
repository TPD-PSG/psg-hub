// The website photo of a kit item (11 Dec 2026): POST { photo: { name, dataUrl } } puts it in (replacing
// any before), DELETE takes it off. Staff of the rentals space only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { readPhotos } from "@/lib/incidents";
import { saveFile, removeFile, loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { pingRentalsSites } from "@/lib/rentalsWeb";

const load = async (id: string) => { const n = Number(id); return Number.isInteger(n) ? prisma.rentalProduct.findUnique({ where: { id: n }, select: { id: true, entityId: true, photoKey: true, onWebsite: true } }) : null; };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const f = await prisma.rentalProduct.findUnique({ where: { id: p.id }, select: { photoName: true, photoMime: true, photoKey: true, photoData: true } });
  const buf = f ? await loadFile(f.photoKey, f.photoData) : null;
  if (!buf) return notFound();
  return new NextResponse(buf, { headers: fileHeaders(f!.photoMime, f!.photoName ?? "photo", { "Cache-Control": "private, max-age=60" }) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const ph = readPhotos(b.photo ? [b.photo] : [], 1);
  if ("error" in ph) return bad(ph.error);
  if (!ph.photos.length) return bad("Add a photo");
  const f = ph.photos[0];
  const saved = await saveFile("rental-web", f.name, f.buffer, f.mime);
  await prisma.rentalProduct.update({ where: { id: p.id }, data: { photoName: f.name, photoMime: f.mime, photoKey: saved.key, photoData: saved.base64, photoAt: new Date() } });
  if (p.photoKey && p.photoKey !== saved.key) await removeFile(p.photoKey).catch(() => null);
  if (p.onWebsite) pingRentalsSites();
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  await prisma.rentalProduct.update({ where: { id: p.id }, data: { photoName: null, photoMime: null, photoKey: null, photoData: null, photoAt: null } });
  await removeFile(p.photoKey).catch(() => null);
  if (p.onWebsite) pingRentalsSites();
  return NextResponse.json({ deleted: true });
}
