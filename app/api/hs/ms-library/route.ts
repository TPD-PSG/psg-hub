// Group H&S (11 Dec 2026): the library of method statements. GET the list (any staff), POST a new one
// (admins and PSG's H&S leads), optionally from a show's method statement ({ fromMsId }).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canEditMsLibrary, msLibraryFields, msLibraryList } from "@/lib/hsMsLibrary";
import { hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json({ library: await msLibraryList(), edit: await canEditMsLibrary(me.userId, me.role) });
}

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  if (!await canEditMsLibrary(me.userId, me.role)) return NextResponse.json({ error: "Only admins and the H&S leads add to the library" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const f = msLibraryFields(b);
  if (!f.title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const m = await prisma.hsMsLibrary.create({ data: { ...f, title: f.title, createdById: me.userId, updatedName: me.name || null } });
  return NextResponse.json({ id: m.id }, { status: 201 });
}
