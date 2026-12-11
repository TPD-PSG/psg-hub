// Group H&S (11 Dec 2026): save a show's method statement into the library (admins and PSG's H&S leads),
// without the show's own links to its RAs or its sign-off.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canEditMsLibrary } from "@/lib/hsMsLibrary";
import { loadMs } from "../../load";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadMs((await params).id);
  if (r instanceof NextResponse) return r;
  if (!await canEditMsLibrary(r.me.userId, r.me.role)) return NextResponse.json({ error: "Only admins and the H&S leads add to the library" }, { status: 403 });
  const s = r.ms;
  const m = await prisma.hsMsLibrary.create({ data: { title: s.title, summary: s.summary, steps: s.steps, ppe: s.ppe, equipment: s.equipment, tickets: s.tickets, createdById: r.me.userId, updatedName: r.me.name || null } });
  return NextResponse.json({ id: m.id }, { status: 201 });
}
