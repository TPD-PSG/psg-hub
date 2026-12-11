// Group H&S (11 Dec 2026): one library method statement. Any staff read it; admins and PSG's H&S leads
// change or remove it. Shows that copied it keep their own copy.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { MS_LIB_SIGNOFF_OFF, canEditMsLibrary, msLibraryDetail, msLibraryFields } from "@/lib/hsMsLibrary";
import { hsStaff } from "../../staff";

export const dynamic = "force-dynamic";

async function load(idParam: string, write: boolean) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const m = await prisma.hsMsLibrary.findUnique({ where: { id: Number(idParam) || 0 }, select: { id: true, archived: true } });
  if (!m || m.archived) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (write && !await canEditMsLibrary(me.userId, me.role)) return NextResponse.json({ error: "Only admins and the H&S leads change the library" }, { status: 403 });
  return { me, m };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await load((await params).id, false);
  if (r instanceof NextResponse) return r;
  return NextResponse.json(await msLibraryDetail(r.m.id, r.me.userId, r.me.role));
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await load((await params).id, true);
  if (r instanceof NextResponse) return r;
  const f = msLibraryFields(await req.json().catch(() => ({})));
  if (!f.title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  await prisma.hsMsLibrary.update({ where: { id: r.m.id }, data: { ...f, title: f.title, updatedName: r.me.name || null, ...MS_LIB_SIGNOFF_OFF } });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await load((await params).id, true);
  if (r instanceof NextResponse) return r;
  await prisma.hsMsLibrary.update({ where: { id: r.m.id }, data: { archived: true } });
  return NextResponse.json({ ok: true });
}
