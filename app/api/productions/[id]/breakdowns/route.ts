// Schedule breakdowns (17 Dec 2026): a production's simple days × sessions grids, for anyone who can open the production
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { daysBetween, parseRows, readRows } from "@/lib/scheduleBreakdown";

export const dynamic = "force-dynamic";

const view = (b: { id: number; name: string; overnight: boolean; rows: string; updatedAt: Date }) => ({ id: b.id, name: b.name, overnight: b.overnight, rows: parseRows(b.rows), updatedAt: b.updatedAt });

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const list = await prisma.scheduleBreakdown.findMany({ where: { productionId: Number(id) }, orderBy: { createdAt: "asc" } });
  return NextResponse.json(list.map(view));
}

/** { name, from?, to? }: a new breakdown, a row a day from `from` to `to` (or { rows } to copy one) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) return NextResponse.json({ error: "Give the breakdown a name" }, { status: 400 });
  let rows;
  if (body.rows !== undefined) {
    const r = readRows(body.rows);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    rows = r.rows;
  } else {
    if (body.from && body.to && String(body.to) < String(body.from)) return NextResponse.json({ error: "The last day can't be before the first" }, { status: 400 });
    rows = body.from && body.to ? daysBetween(String(body.from), String(body.to)) : [];
  }
  const b = await prisma.scheduleBreakdown.create({
    data: { productionId: Number(id), name, overnight: body.overnight !== false, rows: JSON.stringify(rows), updatedById: access.userId },
  });
  return NextResponse.json(view(b), { status: 201 });
}
