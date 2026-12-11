// 11 Dec 2026: the signed-in person's own saved signature. GET it (for "Use my saved signature" in a
// signing box), PUT a new one (drawn or uploaded on My Profile, sent as a PNG data URL) or DELETE it.
// Only ever your own: there's no way to read or set anyone else's.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
const MAX = 400_000; // a signature PNG is a few tens of KB

async function me() {
  const session = await auth();
  const id = Number((session?.user as { id?: string } | undefined)?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET() {
  const userId = await me();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const s = await prisma.userSignature.findUnique({ where: { userId }, select: { png: true, updatedAt: true } });
  return NextResponse.json({ png: s?.png ?? null, updatedAt: s?.updatedAt.toISOString() ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  const userId = await me();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const png = typeof b.png === "string" ? b.png : "";
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png)) return NextResponse.json({ error: "That isn't a signature picture" }, { status: 400 });
  if (png.length > MAX) return NextResponse.json({ error: "That picture is too big: crop it to just the signature" }, { status: 400 });
  await prisma.userSignature.upsert({ where: { userId }, create: { userId, png }, update: { png } });
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const userId = await me();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await prisma.userSignature.deleteMany({ where: { userId } });
  return NextResponse.json({ ok: true });
}
