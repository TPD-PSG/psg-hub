// Shared venue directory, part 2 (6 Dec 2026): fill a venue's size fields from its tech spec text, and keep the
// list of sizes staff need to check. Rules in lib/venueSizesCore.ts. Never overwrites a value someone entered.
import { prisma } from "@/lib/prisma";
import { readCheckList, readSizes, sizeField, type CheckItem, type TechSpecs } from "./venueSizesCore.ts";

function specsOf(raw: string | null): TechSpecs | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? v as TechSpecs : null;
  } catch { return null; }
}

/** Read one venue's tech spec into its empty size fields. Returns what it filled and what it left to check. */
export async function readVenueSizes(venueId: number): Promise<{ filled: number; toCheck: number } | null> {
  const v = await prisma.venue.findUnique({ where: { id: venueId }, select: { techSpecs: true, sizesToCheck: true, detail: true, dropOff: true } });
  if (!v) return null;
  const current: Record<string, unknown> = { ...(v.dropOff ?? {}), ...(v.detail ?? {}) };
  const { fill, check } = readSizes(specsOf(v.techSpecs), current);

  const detail = Object.fromEntries(fill.filter(f => f.target === "detail").map(f => [f.field, f.value]));
  const dropOff = Object.fromEntries(fill.filter(f => f.target === "dropOff").map(f => [f.field, f.value]));
  // Keep earlier questions for fields that are still empty; a fresh reading of the same field replaces its question
  const keep = readCheckList(v.sizesToCheck).filter(i => !check.some(c => c.field === i.field) && !fill.some(f => f.field === i.field) && (current[i.field] ?? null) === null);
  const list = [...keep, ...check];

  await prisma.$transaction([
    ...(Object.keys(detail).length ? [prisma.venueDetail.upsert({ where: { venueId }, create: { venueId, ...detail }, update: detail })] : []),
    ...(Object.keys(dropOff).length ? [prisma.venueDropOff.upsert({ where: { venueId }, create: { venueId, ...dropOff }, update: dropOff })] : []),
    prisma.venue.update({ where: { id: venueId }, data: { sizesToCheck: list.length ? JSON.stringify(list) : null, sizesReadAt: new Date() } }),
  ]);
  return { filled: fill.length, toCheck: list.length };
}

/** Once per venue: every venue whose tech spec hasn't been read for sizes yet (runs after each deploy). */
export async function readAllVenueSizes(): Promise<{ venues: number; filled: number; toCheck: number }> {
  const ids = await prisma.venue.findMany({ where: { sizesReadAt: null }, select: { id: true } });
  let filled = 0, toCheck = 0;
  for (const { id } of ids) {
    const r = await readVenueSizes(id).catch(() => null);
    if (r) { filled += r.filled; toCheck += r.toCheck; }
  }
  return { venues: ids.length, filled, toCheck };
}

/** Staff answer one question: use the suggested size, or turn it down. */
export async function answerSizeCheck(venueId: number, field: string, use: boolean): Promise<"ok" | "not_found" | "no_suggestion"> {
  const v = await prisma.venue.findUnique({ where: { id: venueId }, select: { sizesToCheck: true } });
  const list = readCheckList(v?.sizesToCheck);
  const item = list.find(i => i.field === field);
  const f = sizeField(field);
  if (!v || !item || !f) return "not_found";
  if (use && item.suggest === null) return "no_suggestion";
  const rest = list.filter(i => i.field !== field);
  const value = { [field]: item.suggest };
  await prisma.$transaction([
    ...(use ? [f.target === "detail"
      ? prisma.venueDetail.upsert({ where: { venueId }, create: { venueId, ...value }, update: value })
      : prisma.venueDropOff.upsert({ where: { venueId }, create: { venueId, ...value }, update: value })] : []),
    prisma.venue.update({ where: { id: venueId }, data: { sizesToCheck: rest.length ? JSON.stringify(rest) : null } }),
  ]);
  return "ok";
}

/** A section was saved by hand: staff have looked at its sizes, so its questions go. */
export function withoutSection(raw: string | null | undefined, section: string): string | null {
  const rest = readCheckList(raw).filter((i: CheckItem) => i.section !== section);
  return rest.length ? JSON.stringify(rest) : null;
}
