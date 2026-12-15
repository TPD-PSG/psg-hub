// Storage (15 Dec 2026): a booking's own logo, for a client show that isn't one of our productions.
// GET the picture; POST a PNG, JPG or WebP (form field "logo"); DELETE to take it off. Any staff.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import { storageViewer } from "@/lib/storageServer";
import { LOGO_TYPES, MAX_LOGO_BYTES } from "@/lib/storageBookingLogo";

export const dynamic = "force-dynamic";
const idOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  const b = id ? await prisma.storageBooking.findUnique({ where: { id }, select: { logoMime: true, logoKey: true, logoData: true } }) : null;
  const buf = b?.logoMime ? await loadFile(b.logoKey, b.logoData) : null;
  if (!buf) return NextResponse.json({ error: "No logo" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": b!.logoMime!, "Cache-Control": "private, max-age=86400" } });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  const b = id ? await prisma.storageBooking.findUnique({ where: { id }, select: { id: true, logoKey: true } }) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("logo");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose a logo to upload" }, { status: 400 });
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return NextResponse.json({ error: "The logo needs to be a PNG, JPG or WebP picture" }, { status: 400 });
  if (file.size > MAX_LOGO_BYTES) return NextResponse.json({ error: "The logo is too big: 5 MB at most" }, { status: 400 });
  const saved = await saveFile("storage-logos", `${b.id}-${file.name}`, Buffer.from(await file.arrayBuffer()), file.type);
  const logoAt = new Date();
  await prisma.storageBooking.update({ where: { id: b.id }, data: { logoName: file.name.slice(0, 200), logoMime: file.type, logoKey: saved.key, logoData: saved.base64, logoAt } });
  if (b.logoKey && b.logoKey !== saved.key) await removeFile(b.logoKey).catch(() => {});
  return NextResponse.json({ logoAt, logoName: file.name }, { status: 201 });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  const b = id ? await prisma.storageBooking.findUnique({ where: { id }, select: { id: true, logoKey: true } }) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.storageBooking.update({ where: { id: b.id }, data: { logoName: null, logoMime: null, logoKey: null, logoData: null, logoAt: null } });
  if (b.logoKey) await removeFile(b.logoKey).catch(() => {});
  return NextResponse.json({ ok: true });
}
