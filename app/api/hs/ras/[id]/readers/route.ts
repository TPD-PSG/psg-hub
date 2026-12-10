// Group H&S stage 3 (10 Dec 2026): who must read an assessment. Editors set the list (staff with a
// login, or anyone else by name) and mark paper signatures; staff sign for themselves in the Hub once
// it's in force.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadRa } from "../../load";

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  const { d } = r;
  if (!d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads set who reads it" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (!Array.isArray(b.readers) || b.readers.length > 200) return NextResponse.json({ error: "No list sent" }, { status: 400 });
  const staff = new Map((await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name || u.email]));
  const rows: { userId: number | null; name: string; position: string | null }[] = [];
  for (const x of b.readers as Record<string, unknown>[]) {
    const userId = x.userId == null || x.userId === "" ? null : Number(x.userId);
    if (userId !== null && !staff.has(userId)) return NextResponse.json({ error: "Pick someone with a staff login, or type a name" }, { status: 400 });
    const name = userId ? staff.get(userId)! : text(x.name, 120);
    if (!name) return NextResponse.json({ error: "Every reader needs a name" }, { status: 400 });
    if (userId && rows.some(y => y.userId === userId)) continue;
    rows.push({ userId, name, position: text(x.position, 120) });
  }
  // Keep the signatures of people still on the list
  const before = d.ra.readers;
  const kept = (x: (typeof rows)[number]) => before.find(y => (x.userId ? y.userId === x.userId : !y.userId && y.name === x.name));
  await prisma.$transaction([
    prisma.hsRaReader.deleteMany({ where: { assessmentId: d.ra.id } }),
    prisma.hsRaReader.createMany({ data: rows.map((x, i) => ({ assessmentId: d.ra.id, ...x, signedAt: kept(x)?.signedAt ?? null, via: kept(x)?.via ?? null, sortOrder: i + 1 })) }),
  ]);
  return NextResponse.json({ ok: true });
}

/** The signed-in person reads and signs it (it must be in force). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  const { d, me } = r;
  if (d.ra.status !== "current") return NextResponse.json({ error: "It isn't in force yet" }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  if (b.confirm !== true) return NextResponse.json({ error: "Tick to say you've read and understood it" }, { status: 400 });
  const pos = text(b.position, 120);
  await prisma.hsRaReader.upsert({
    where: { assessmentId_userId: { assessmentId: d.ra.id, userId: me.userId } },
    update: { signedAt: new Date(), via: "hub", ...(pos ? { position: pos } : {}) },
    create: { assessmentId: d.ra.id, userId: me.userId, name: d.me.name || me.name, position: pos, signedAt: new Date(), via: "hub", sortOrder: d.ra.readers.length + 1 },
  });
  return NextResponse.json({ ok: true });
}

/** An editor records that someone signed on paper (or clears it). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  const { d } = r;
  if (!d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads record paper signatures" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const reader = d.ra.readers.find(x => x.id === Number(b.readerId));
  if (!reader) return NextResponse.json({ error: "Not on the list" }, { status: 404 });
  if (b.signedOn === null) { await prisma.hsRaReader.update({ where: { id: reader.id }, data: { signedAt: null, via: null } }); return NextResponse.json({ ok: true }); }
  const at = new Date(String(b.signedOn ?? ""));
  if (Number.isNaN(at.getTime()) || at > new Date()) return NextResponse.json({ error: "When did they sign?" }, { status: 400 });
  await prisma.hsRaReader.update({ where: { id: reader.id }, data: { signedAt: at, via: "paper" } });
  return NextResponse.json({ ok: true });
}
