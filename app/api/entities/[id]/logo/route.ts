// Upload or remove a company's logo (admins only). It's served at /api/spaces/<slug>/logo, and here to
// PSG staff (Company details, 14 Dec 2026), so a company with no space can still see its logo.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { saveFile, removeFile, loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { ENTITY_SELECT } from "@/lib/entities";

const TYPES = ["image/png", "image/jpeg", "image/webp"]; // no SVG: it can carry script
const MAX = 1024 * 1024;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return new Response("Forbidden", { status: 403 });
  const e = await prisma.entity.findUnique({ where: { id: Number((await params).id) || 0 }, select: { logoKey: true, logoData: true, logoMime: true } });
  if (!e?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(e.logoMime, "logo", { "Cache-Control": "private, max-age=3600" }) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = parseInt((await params).id);
  const existing = await prisma.entity.findUnique({ where: { id }, select: { logoKey: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 });
  const file = form.get("logo");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (!TYPES.includes(file.type)) return NextResponse.json({ error: "Logo must be PNG, JPEG or WebP" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "Logo must be under 1 MB" }, { status: 400 });
  const stored = await saveFile("entity-logos", file.name, await file.arrayBuffer(), file.type);
  const entity = await prisma.entity.update({
    where: { id },
    data: { logoKey: stored.key, logoData: stored.base64, logoMime: file.type },
    select: ENTITY_SELECT,
  });
  if (existing.logoKey) await removeFile(existing.logoKey).catch(() => {});
  return NextResponse.json(entity);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = parseInt((await params).id);
  const existing = await prisma.entity.findUnique({ where: { id }, select: { logoKey: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const entity = await prisma.entity.update({ where: { id }, data: { logoKey: null, logoData: null, logoMime: null }, select: ENTITY_SELECT });
  if (existing.logoKey) await removeFile(existing.logoKey).catch(() => {});
  return NextResponse.json(entity);
}
