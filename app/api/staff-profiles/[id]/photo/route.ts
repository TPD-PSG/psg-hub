// A staff profile's photo: seen by PSG staff in the workshop's space and by the person themselves;
// set or removed by PSG staff in the space.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, saveFile, removeFile } from "@/lib/storage";
import { staffForWorkshop } from "@/lib/staffServer";
import { canSeeCompanyRecord } from "@/lib/spaces";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const load = (id: string) => (/^\d+$/.test(id) ? prisma.staffProfile.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true, email: true, photoKey: true, photoData: true, photoMime: true } }) : null);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p || !(p.photoKey || p.photoData)) return new Response("Not found", { status: 404 });
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; email?: string } | undefined;
  if (!u?.id) return new Response("Unauthorized", { status: 401 });
  const self = !!p.email && u.email?.toLowerCase() === p.email.toLowerCase();
  const staff = (u.role === "admin" || u.role === "member") && (await canSeeCompanyRecord({ id: Number(u.id), role: u.role }, p.entityId));
  if (!self && !staff) return new Response("Forbidden", { status: 403 });
  const bytes = await loadFile(p.photoKey, p.photoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(p.photoMime ?? "image/jpeg", "photo", { "Cache-Control": "private, max-age=604800, immutable" }) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(p.entityId);
  if ("error" in who) return who.error;
  const form = await req.formData().catch(() => null);
  const f = form?.get("photo");
  if (!(f instanceof File) || !f.size) return NextResponse.json({ error: "Choose a photo" }, { status: 400 });
  if (!TYPES.includes(f.type)) return NextResponse.json({ error: "Photos must be JPEG, PNG or WebP" }, { status: 400 });
  if (f.size > 5 * 1024 * 1024) return NextResponse.json({ error: "The photo must be under 5 MB" }, { status: 400 });
  const stored = await saveFile("staff-photos", f.name || "photo.jpg", await f.arrayBuffer(), f.type);
  if (p.photoKey) await removeFile(p.photoKey).catch(() => {});
  const u = await prisma.staffProfile.update({ where: { id: p.id }, data: { photoKey: stored.key, photoData: stored.base64, photoMime: f.type }, select: { id: true, updatedAt: true } });
  return NextResponse.json({ photoUrl: `/api/staff-profiles/${u.id}/photo?v=${u.updatedAt.getTime()}` });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(p.entityId);
  if ("error" in who) return who.error;
  if (p.photoKey) await removeFile(p.photoKey).catch(() => {});
  await prisma.staffProfile.update({ where: { id: p.id }, data: { photoKey: null, photoData: null, photoMime: null } });
  return NextResponse.json({ photoUrl: null });
}
