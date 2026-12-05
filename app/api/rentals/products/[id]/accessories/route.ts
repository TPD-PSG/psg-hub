// A product's accessories (5 Dec 2026): other products from the same kit that go out with it, so
// many per unit. Sent as the whole list each time: [{ productId, quantity }].
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";

const SELECT = { accessoryId: true, quantity: true, accessory: { select: { id: true, name: true, category: true } } } as const;

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseInt((await params).id);
  const p = Number.isInteger(id) ? await prisma.rentalProduct.findUnique({ where: { id }, select: { id: true, entityId: true } }) : null;
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const body = await req.json().catch(() => null);
  const raw = body?.accessories;
  if (!Array.isArray(raw)) return bad("Accessories must be a list");
  if (raw.length > 30) return bad("Up to 30 accessories");
  const list: { accessoryId: number; quantity: number }[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    const accessoryId = Number(x?.productId), quantity = Number(x?.quantity ?? 1);
    if (!Number.isInteger(accessoryId)) return bad("Each accessory needs a product");
    if (accessoryId === p.id) return bad("A product can't be its own accessory");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) return bad("Accessories are 1 to 100 per unit");
    if (list.some(l => l.accessoryId === accessoryId)) return bad("That accessory is listed twice");
    list.push({ accessoryId, quantity });
  }
  const found = await prisma.rentalProduct.count({ where: { id: { in: list.map(l => l.accessoryId) }, entityId: p.entityId } });
  if (found !== list.length) return bad("An accessory isn't in this company's kit");
  const saved = await prisma.$transaction(async tx => {
    await tx.rentalAccessory.deleteMany({ where: { productId: p.id } });
    if (list.length) await tx.rentalAccessory.createMany({ data: list.map((l, i) => ({ ...l, productId: p.id, sortOrder: i })) });
    return tx.rentalAccessory.findMany({ where: { productId: p.id }, orderBy: { sortOrder: "asc" }, select: SELECT });
  });
  return NextResponse.json({ accessories: saved });
}
