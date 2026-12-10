// Group Health & Safety (10 Dec 2026): admins link each H&S company to the Hub company whose
// incidents, equipment checks and tickets count towards it.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function PUT(req: Request) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const links: unknown = body.links;
  if (!Array.isArray(links)) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  const companies = await prisma.hsCompany.findMany({ select: { id: true } });
  const entities = new Set((await prisma.entity.findMany({ where: { archived: false }, select: { id: true } })).map(e => e.id));
  for (const l of links as { id?: unknown; entityId?: unknown }[]) {
    const id = Number(l?.id), entityId = l?.entityId == null || l.entityId === "" ? null : Number(l.entityId);
    if (!companies.some(c => c.id === id)) return NextResponse.json({ error: "Unknown H&S company" }, { status: 400 });
    if (entityId !== null && !entities.has(entityId)) return NextResponse.json({ error: "Unknown Hub company" }, { status: 400 });
  }
  const used = (links as { entityId?: unknown }[]).map(l => l.entityId).filter(v => v != null && v !== "").map(Number);
  if (new Set(used).size !== used.length) return NextResponse.json({ error: "Each Hub company can count towards one H&S company only" }, { status: 400 });
  await prisma.$transaction((links as { id: unknown; entityId?: unknown }[]).map(l => prisma.hsCompany.update({ where: { id: Number(l.id) }, data: { entityId: l.entityId == null || l.entityId === "" ? null : Number(l.entityId) } })));
  return NextResponse.json({ ok: true });
}
