// One schedule breakdown (17 Dec 2026): save its name, Overnight column and rows; or delete it
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { parseRows, readRows } from "@/lib/scheduleBreakdown";

export const dynamic = "force-dynamic";

async function load(id: string, bid: string) {
  const access = await requireProductionAccess(id);
  if ("error" in access) return { error: access.error };
  const b = await prisma.scheduleBreakdown.findUnique({ where: { id: Number(bid) || 0 } });
  if (!b || b.productionId !== Number(id)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { access, b };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const l = await load(id, bid);
  if ("error" in l) return l.error;
  const body = await req.json().catch(() => ({}));
  const data: { name?: string; overnight?: boolean; rows?: string; updatedById: number | null } = { updatedById: l.access.userId };
  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) return NextResponse.json({ error: "Give the breakdown a name" }, { status: 400 });
    data.name = name;
  }
  if ("overnight" in body) data.overnight = body.overnight === true;
  if ("rows" in body) {
    const r = readRows(body.rows);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    data.rows = JSON.stringify(r.rows);
  }
  const b = await prisma.scheduleBreakdown.update({ where: { id: l.b.id }, data });
  return NextResponse.json({ id: b.id, name: b.name, overnight: b.overnight, rows: parseRows(b.rows), updatedAt: b.updatedAt });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const l = await load(id, bid);
  if ("error" in l) return l.error;
  await prisma.scheduleBreakdown.delete({ where: { id: l.b.id } });
  return NextResponse.json({ deleted: true });
}
