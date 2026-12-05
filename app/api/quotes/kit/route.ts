// The kit picker on sales quotes (5 Dec 2026): everything it can add, in one go.
//  - hire: PSG Rentals kit (every rentals company), with rates, accessories and how many units are in service.
//    It's the rate card clients already get, so every staff member sees it.
//  - stock: the quote company's own stock list (?entityId=), only if the person can see that company.
// Staff only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { myCompanyLimit, inScope } from "@/lib/companyScope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const who = await requireStaff();
  if ("error" in who) return who.error;
  const entityId = Number(new URL(req.url).searchParams.get("entityId")) || null;
  const limit = await myCompanyLimit();
  const [rentals, stock] = await Promise.all([
    prisma.entity.findMany({
      where: { spaceKind: "rentals", hasSpace: true, archived: false },
      select: {
        id: true, name: true,
        rentalProducts: {
          where: { archived: false },
          select: {
            id: true, name: true, category: true, manufacturer: true, model: true, dayRate: true, weekRate: true,
            accessories: { where: { accessory: { archived: false } }, select: { accessoryId: true, quantity: true }, orderBy: { sortOrder: "asc" } },
            _count: { select: { units: { where: { status: "available" } } } },
          },
          orderBy: { name: "asc" },
        },
      },
      orderBy: { sortOrder: "asc" },
    }),
    entityId && inScope(limit, entityId)
      ? prisma.stockItem.findMany({
        where: { entityId, archived: false },
        select: { id: true, name: true, unit: true, quantity: true, unitCost: true, section: true },
        orderBy: { name: "asc" }, take: 2000,
      })
      : Promise.resolve([]),
  ]);
  return NextResponse.json({
    hire: rentals.filter(e => e.rentalProducts.length).map(e => ({
      company: e.name,
      products: e.rentalProducts.map(p => ({
        id: p.id, name: p.name, category: p.category, manufacturer: p.manufacturer, model: p.model, dayRate: p.dayRate, weekRate: p.weekRate,
        inService: p._count.units, accessories: p.accessories.map(a => ({ productId: a.accessoryId, quantity: a.quantity })),
      })),
    })),
    stock,
  });
}
