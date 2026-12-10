// Group H&S stage 2 (10 Dec 2026): on a booking link, the crew member sees the H&S policy in force
// and says they've read it (once per version).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentPolicy } from "@/lib/hsPolicy";

const load = (token: string) => (/^[A-Za-z0-9_-]{20,64}$/.test(token) ? prisma.crewOffer.findUnique({ where: { token }, select: { crewId: true, crew: { select: { name: true } } } }) : null);

async function state(crewId: number) {
  const v = await currentPolicy();
  if (!v) return { policy: null, read: false };
  const read = await prisma.hsPolicyRead.findUnique({ where: { versionId_crewId: { versionId: v.id, crewId } }, select: { signedAt: true } });
  return { policy: { id: v.id, number: v.number, url: "/hs-policy" }, read: !!read };
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await load((await params).token);
  if (!o) return NextResponse.json({ error: "This link isn't right" }, { status: 404 });
  return NextResponse.json(await state(o.crewId));
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await load((await params).token);
  if (!o) return NextResponse.json({ error: "This link isn't right" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const v = await currentPolicy();
  if (!v) return NextResponse.json({ error: "There's no policy to read" }, { status: 409 });
  if (b.versionId !== v.id) return NextResponse.json({ error: "The policy has been updated: read the new version" }, { status: 409 });
  await prisma.hsPolicyRead.upsert({ where: { versionId_crewId: { versionId: v.id, crewId: o.crewId } }, update: {}, create: { versionId: v.id, crewId: o.crewId, name: o.crew.name, via: "booking" } });
  return NextResponse.json(await state(o.crewId));
}
