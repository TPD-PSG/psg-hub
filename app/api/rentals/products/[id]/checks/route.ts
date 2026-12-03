// The inspections every unit of a product needs (3 Dec 2026). PUT { checks: [{ id?, kind, label?, intervalMonths }] }
// replaces the list; a check taken off loses its results, so the page asks first.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad, text } from "@/lib/rentalAccess";
import { CHECK_KINDS } from "@/lib/rentalRepairs";

const load = (id: number) => prisma.rentalProduct.findUnique({ where: { id }, select: { id: true, entityId: true } });
const list = (productId: number) => prisma.rentalCheck.findMany({ where: { productId }, orderBy: { sortOrder: "asc" } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load(parseInt((await params).id));
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  return NextResponse.json(await list(p.id));
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load(parseInt((await params).id));
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  if (!Array.isArray(b.checks) || b.checks.length > 10) return bad("Up to 10 checks");
  const rows: { id: number | null; kind: string; label: string | null; intervalMonths: number }[] = [];
  for (const c of b.checks) {
    if (!c || typeof c.kind !== "string" || !(c.kind in CHECK_KINDS)) return bad("Each check is PAT, LOLER, visual, service, calibration or other");
    const label = text(c.label, 60);
    if (c.kind === "other" && !label) return bad("Name the other check");
    const months = Number(c.intervalMonths);
    if (!Number.isInteger(months) || months < 1 || months > 120) return bad("How often is 1 to 120 months");
    if (rows.some(r => r.kind === c.kind && r.label === label)) return bad("The same check is in twice");
    rows.push({ id: c.id ? Number(c.id) : null, kind: c.kind, label, intervalMonths: months });
  }
  const had = await list(p.id);
  if (rows.some(r => r.id && !had.some(h => h.id === r.id))) return bad("That check isn't on this product");
  const keep = new Set(rows.map(r => r.id).filter(Boolean));
  await prisma.$transaction([
    prisma.rentalCheck.deleteMany({ where: { productId: p.id, id: { notIn: [...keep] as number[] } } }),
    ...rows.map((r, i) => r.id
      ? prisma.rentalCheck.update({ where: { id: r.id }, data: { kind: r.kind, label: r.label, intervalMonths: r.intervalMonths, sortOrder: i } })
      : prisma.rentalCheck.create({ data: { productId: p.id, kind: r.kind, label: r.label, intervalMonths: r.intervalMonths, sortOrder: i } })),
  ]);
  return NextResponse.json(await list(p.id));
}
