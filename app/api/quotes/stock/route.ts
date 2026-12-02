// While building a quote (help desk #6, 2 Dec 2026): a material that isn't in stock yet can be added
// to the quote's company stock list for next time — name, unit and our cost, with nothing in stock.
// POST { entityId, name, unit?, unitCost? }. PSG staff who can open that company's space only.
// Something already on the list (same name, any case) isn't added twice: 409 with the item.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { canSeeSpace } from "@/lib/spaces";
import { stockFields } from "@/lib/stockFields";

export async function POST(req: Request) {
  const who = await requireStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Nothing sent" }, { status: 400 });
  const entityId = Number(b.entityId);
  const entity = Number.isInteger(entityId) && entityId > 0 ? await prisma.entity.findUnique({ where: { id: entityId }, select: { id: true, name: true, hasSpace: true, archived: true } }) : null;
  if (!entity || !entity.hasSpace || entity.archived) return NextResponse.json({ error: "Choose a company with a stock list first" }, { status: 400 });
  if (!(await canSeeSpace({ id: who.userId, role: who.role }, entity.id))) return NextResponse.json({ error: "That company's stock isn't yours" }, { status: 403 });
  const f = await stockFields({ name: b.name, unit: b.unit, unitCost: b.unitCost }, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const name = f.data.name as string;
  const same = (await prisma.stockItem.findMany({ where: { entityId: entity.id, archived: false }, select: { id: true, name: true, unit: true, unitCost: true } }))
    .find(s => s.name.trim().toLowerCase() === name.toLowerCase());
  if (same) return NextResponse.json({ error: `${same.name} is already on ${entity.name}'s stock list`, item: same }, { status: 409 });
  const item = await prisma.stockItem.create({ data: { ...f.data, name, quantity: 0, entityId: entity.id }, select: { id: true, name: true, unit: true, unitCost: true } });
  return NextResponse.json({ item, company: entity.name }, { status: 201 });
}
