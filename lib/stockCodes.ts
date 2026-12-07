// Stock item codes (8 Dec 2026, Toby): every workshop stock item has a code, printed as a QR label and
// scanned to book it out to a build or count it in a stock take. Items from Flex keep their Flex number
// (like 01140); anything else gets the next number after the highest, five digits.
import { prisma } from "@/lib/prisma";

export const padCode = (n: number) => String(n).padStart(5, "0");
export function nextFrom(codes: (string | null)[]) {
  const nums = codes.map(c => (c && /^\d+$/.test(c) ? Number(c) : 0));
  return padCode(Math.max(0, ...nums) + 1);
}

/** The next free code for a company's stock. */
export async function nextCode(entityId: number) {
  const rows = await prisma.stockItem.findMany({ where: { entityId, code: { not: null } }, select: { code: true } });
  return nextFrom(rows.map(r => r.code));
}

/** Give any item without a code one (oldest first). Cheap when they all have one. */
export async function ensureCodes(entityId: number) {
  const missing = await prisma.stockItem.findMany({ where: { entityId, code: null }, select: { id: true, flexCode: true }, orderBy: { id: "asc" } });
  if (!missing.length) return;
  const taken = new Set((await prisma.stockItem.findMany({ where: { entityId, code: { not: null } }, select: { code: true } })).map(r => r.code!));
  for (const m of missing) {
    const code = m.flexCode && !taken.has(m.flexCode) ? m.flexCode : nextFrom([...taken]);
    taken.add(code);
    await prisma.stockItem.update({ where: { id: m.id }, data: { code } }).catch(() => null); // someone else got there first: fine
  }
}
