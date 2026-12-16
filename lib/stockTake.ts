// Stock take (8 Dec 2026): the database side. See lib/stockTakeCore.ts for the rules.
import { prisma } from "@/lib/prisma";
import { NO_SECTION } from "@/lib/stockSections";
import { diffOf, valueOf, type TakeLine } from "@/lib/stockTakeCore";

export const TAKE_SELECT = {
  id: true, number: true, section: true, status: true, note: true, startedAt: true, sentForCheckAt: true, finishedAt: true, applied: true, value: true, entityId: true,
  startedBy: { select: { name: true } }, finishedBy: { select: { name: true } }, _count: { select: { lines: true } },
} as const;

/** Start a stock take of everything, or one section ("Other" = items with no section). One open at a time. */
export async function startTake(entityId: number, section: string | null, userId: number) {
  if (await prisma.stockTake.count({ where: { entityId, status: "counting" } })) return { error: "There's already a stock take going: finish or cancel it first" };
  const items = await prisma.stockItem.findMany({
    where: { entityId, archived: false, ...(section == null ? {} : section === NO_SECTION ? { OR: [{ section: null }, { section: "" }] } : { section }) },
    select: { id: true },
  });
  if (!items.length) return { error: section ? `There's nothing in ${section} to count` : "There's no stock to count yet" };
  const last = await prisma.stockTake.findFirst({ where: { entityId }, orderBy: { number: "desc" }, select: { number: true } });
  const take = await prisma.stockTake.create({ data: { entityId, number: (last?.number ?? 0) + 1, section, startedById: userId, lines: { create: items.map(i => ({ itemId: i.id })) } } });
  return { take };
}

export async function takeLines(takeId: number): Promise<TakeLine[]> {
  const lines = await prisma.stockTakeLine.findMany({
    where: { takeId }, include: { item: { select: { name: true, code: true, unit: true, section: true, unitCost: true, quantity: true } }, countedBy: { select: { name: true } } },
  });
  return lines.map(l => ({
    id: l.id, itemId: l.itemId, name: l.item.name, code: l.item.code, unit: l.item.unit, section: l.item.section, unitCost: l.item.unitCost, quantity: l.item.quantity,
    expected: l.expected, counted: l.counted, countedBy: l.countedBy?.name ?? null, countedAt: l.countedAt?.toISOString() ?? null, note: l.note, applied: l.applied,
  })).sort((a, b) => (a.section ?? NO_SECTION).localeCompare(b.section ?? NO_SECTION) || a.name.localeCompare(b.name));
}

/** Record (or clear) a count. What the Hub has now is kept alongside it. */
export async function recordCount(lineId: number, counted: number | null, note: string | null, userId: number) {
  const line = await prisma.stockTakeLine.findUnique({ where: { id: lineId }, include: { item: { select: { quantity: true } } } });
  if (!line) return null;
  return prisma.stockTakeLine.update({
    where: { id: lineId },
    data: counted == null ? { counted: null, expected: null, countedById: null, countedAt: null, note } : { counted, expected: line.item.quantity, countedById: userId, countedAt: new Date(), note },
  });
}

/** Approve: the chosen differences change stock levels (logged as stock moves); the take is done. */
export async function finishTake(take: { id: number; number: number }, lineIds: number[], userId: number) {
  const lines = await prisma.stockTakeLine.findMany({ where: { takeId: take.id, id: { in: lineIds }, counted: { not: null } }, include: { item: { select: { unitCost: true } } } });
  let applied = 0, value = 0;
  await prisma.$transaction(async tx => {
    for (const l of lines) {
      const d = diffOf(l);
      if (!d) continue;
      await tx.stockMove.create({ data: { itemId: l.itemId, change: d, kind: "adjust", unitCost: l.item.unitCost, note: `Stock take ${take.number}${l.note ? `: ${l.note}` : ""}`, userId } });
      await tx.stockItem.update({ where: { id: l.itemId }, data: { quantity: { increment: d } } });
      await tx.stockTakeLine.update({ where: { id: l.id }, data: { applied: true } });
      applied++; value += valueOf({ ...l, unitCost: l.item.unitCost });
    }
    await tx.stockTake.update({ where: { id: take.id }, data: { status: "done", finishedById: userId, finishedAt: new Date(), applied, value: Math.round(value * 100) / 100 } });
  });
  return { applied, value: Math.round(value * 100) / 100 };
}
