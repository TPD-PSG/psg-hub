// A venue's logo (14 Dec 2026): anyone signed in sees it; PSG staff upload or remove it. PNG, JPEG or WebP, under 1 MB.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { fileHeaders } from "@/lib/fileHeaders";
import { saveFile, removeFile, loadFile } from "@/lib/storage";
import { isStaffRole } from "@/lib/spaceStaffPage";

const TYPES = ["image/png", "image/jpeg", "image/webp"]; // no SVG: it can carry script
const MAX = 1024 * 1024;
const idOf = async (params: Promise<{ id: string }>) => Number((await params).id) || 0;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await auth())) return new Response("Unauthorized", { status: 401 });
  const v = await prisma.venue.findUnique({ where: { id: await idOf(params) }, select: { logoKey: true, logoData: true, logoMime: true } });
  if (!v?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(v.logoKey, v.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(v.logoMime, "logo", { "Cache-Control": "private, max-age=3600" }) });
}

async function staffOnly() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaffRole((session.user as { role?: string }).role)) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return null;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = await staffOnly(); if (no) return no;
  const id = await idOf(params);
  const existing = await prisma.venue.findUnique({ where: { id }, select: { logoKey: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("logo");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a logo to upload" }, { status: 400 });
  if (!TYPES.includes(file.type)) return NextResponse.json({ error: "The logo must be PNG, JPEG or WebP" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "The logo must be under 1 MB" }, { status: 400 });
  const stored = await saveFile("venue-logos", file.name, await file.arrayBuffer(), file.type);
  await prisma.venue.update({ where: { id }, data: { logoKey: stored.key, logoData: stored.base64, logoMime: file.type } });
  if (existing.logoKey) await removeFile(existing.logoKey).catch(() => {});
  return NextResponse.json({ ok: true, logoMime: file.type });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = await staffOnly(); if (no) return no;
  const id = await idOf(params);
  const existing = await prisma.venue.findUnique({ where: { id }, select: { logoKey: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.venue.update({ where: { id }, data: { logoKey: null, logoData: null, logoMime: null } });
  if (existing.logoKey) await removeFile(existing.logoKey).catch(() => {});
  return NextResponse.json({ ok: true });
}
