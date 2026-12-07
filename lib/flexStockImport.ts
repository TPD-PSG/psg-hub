// Import from Flex (8 Dec 2026): the database side. See lib/flexStockImportCore.ts for the rules.
import { prisma } from "@/lib/prisma";
import { planFlex, type FlexRow, type PlanRow } from "@/lib/flexStockImportCore";
import { ensureCodes } from "@/lib/stockCodes";

export async function planFor(entityId: number, rows: FlexRow[]): Promise<PlanRow[]> {
  const items = await prisma.stockItem.findMany({ where: { entityId }, select: { id: true, name: true, flexCode: true, section: true, unitCost: true, quantity: true, archived: true } });
  return planFlex(rows, items);
}

/** New items are added (with their Flex stock as opening stock); items already here only get their gaps filled. */
export async function applyFlex(entityId: number, plan: PlanRow[], userId: number) {
  let added = 0, updated = 0;
  for (const p of plan) {
    if (p.action === "new") {
      const free = !(await prisma.stockItem.count({ where: { entityId, code: p.code } }));
      const item = await prisma.stockItem.create({ data: { entityId, name: p.name, unit: "each", quantity: p.quantity, unitCost: p.unitCost, section: p.section, flexCode: p.code, code: free ? p.code : null } });
      if (p.quantity > 0) await prisma.stockMove.create({ data: { itemId: item.id, change: p.quantity, kind: "adjust", note: "Opening stock (from Flex)", unitCost: p.unitCost, userId } });
      added++;
    } else if (p.action === "update" && p.itemId) {
      await prisma.stockItem.update({ where: { id: p.itemId }, data: p.data });
      updated++;
    }
  }
  await ensureCodes(entityId); // any whose Flex number was taken get the next number
  return { added, updated };
}
