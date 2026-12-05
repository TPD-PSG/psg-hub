// Stock locations and counts (PSG Rentals & Crew, 3 Dec 2026). Sites hold a set list of places
// (bays, shelves), each with a label (LOC-<id>). A unit's `location` text is kept in step with its
// place ("Main warehouse · Bay A") so the pick list and inspections show it without a join.
// Counts: scan what's there; a unit found somewhere else moves there (noted); units that should be
// there but weren't found go on a review list, and a lead decides which are lost.
import { prisma } from "@/lib/prisma";
import { cleanBarcode } from "@/lib/rentals";
import { isWorkshopManager } from "@/lib/workshopCalendar";

export const COUNT_STATUS = { counting: "Counting", review: "To review", closed: "Closed", cancelled: "Cancelled" } as const;
export const COUNT_SCOPES = ["all", "site", "location", "category"] as const;
export type CountScope = (typeof COUNT_SCOPES)[number];
export const LOC_PREFIX = "LOC-";
export const locationCode = (id: number) => `${LOC_PREFIX}${String(id).padStart(4, "0")}`;
export const placeText = (siteName: string, name: string) => `${siteName} · ${name}`.slice(0, 160);

/** Leads close counts (deciding what's lost): the company's ticked managers, or admins. */
export const isRentalsLead = (userId: number, role: string, entityId: number) => isWorkshopManager(userId, role, entityId);

/** Re-write the location text on every unit in a place (or every place of a site) after a rename. */
export async function refreshPlaceText(where: { locationId: number } | { siteId: number }) {
  const locs = await prisma.rentalLocation.findMany({ where: "locationId" in where ? { id: where.locationId } : { siteId: where.siteId }, select: { id: true, name: true, site: { select: { name: true } } } });
  for (const l of locs) await prisma.rentalUnit.updateMany({ where: { locationId: l.id }, data: { location: placeText(l.site.name, l.name) } });
}

/** A place in this company, by id or by the code on its label. */
export async function findPlace(entityId: number, ref: unknown) {
  const where = typeof ref === "number" || (typeof ref === "string" && /^\d+$/.test(ref)) ? { id: Number(ref) } : { code: cleanBarcode(ref) };
  if ("code" in where && !where.code) return null;
  const l = await prisma.rentalLocation.findFirst({ where: { ...where, site: { entityId } }, select: { id: true, name: true, code: true, archived: true, site: { select: { id: true, name: true, archived: true } } } });
  return l && !l.archived && !l.site.archived ? l : null;
}
export type Place = NonNullable<Awaited<ReturnType<typeof findPlace>>>;

/** Put units in a place (or take them out of one, with null). Returns how many changed. */
export async function putUnits(unitIds: number[], place: { id: number; name: string; site: { name: string } } | null) {
  if (!unitIds.length) return 0;
  const r = await prisma.rentalUnit.updateMany({ where: { id: { in: unitIds } }, data: place ? { locationId: place.id, location: placeText(place.site.name, place.name) } : { locationId: null, location: null } });
  return r.count;
}

/** Move a unit (and anything packed in it) to a place, outside a count. */
export async function moveUnit(entityId: number, rawCode: unknown, place: Place) {
  const code = cleanBarcode(rawCode);
  const unit = await prisma.rentalUnit.findFirst({ where: { barcode: code, product: { entityId } }, select: { id: true, barcode: true, locationId: true, product: { select: { name: true, isCase: true } }, contents: { select: { id: true } } } });
  if (!unit) return { ok: false as const, status: 404, message: code ? `Nothing here has the barcode ${code}` : "Scan a barcode" };
  const ids = [unit.id, ...(unit.product.isCase ? unit.contents.map(c => c.id) : [])];
  await putUnits(ids, place);
  const packed = ids.length - 1;
  return { ok: true as const, message: `${unit.product.name} ${unit.barcode} → ${place.name}${packed ? ` (and ${packed} packed in it)` : ""}`, moved: ids.length, already: unit.locationId === place.id };
}

// ── Counts ─────────────────────────────────────────────────────────────────────────────────

type CountRow = { id: number; entityId: number; scope: string; siteId: number | null; locationId: number | null; category: string | null };

/** Which units a count covers */
export function scopeWhere(c: CountRow) {
  const base = { product: { entityId: c.entityId } };
  if (c.scope === "location") return { ...base, locationId: c.locationId ?? -1 };
  if (c.scope === "site") return { ...base, place: { siteId: c.siteId ?? -1 } };
  if (c.scope === "category") return { product: { entityId: c.entityId, category: c.category } };
  return base;
}

const UNIT_SELECT = {
  id: true, barcode: true, status: true, locationId: true, location: true, containerId: true, place: { select: { siteId: true } },
  product: { select: { id: true, name: true, category: true, isCase: true } },
  hireUnits: { where: { backAt: null }, select: { hire: { select: { id: true, number: true } } } },
  repairs: { where: { status: "open", where: "supplier", sentAt: { not: null }, backAt: null }, select: { id: true, supplierName: true } },
} as const;

/** Was this unit (where the Hub has it now) inside what's being counted? */
function inScopeNow(c: CountRow, u: { locationId: number | null; place: { siteId: number } | null; product: { category: string | null } }) {
  if (c.scope === "location") return u.locationId === c.locationId;
  if (c.scope === "site") return u.place?.siteId === c.siteId;
  if (c.scope === "category") return u.product.category === c.category;
  return true;
}

/** Why a unit in scope isn't expected on the shelf (null = it should be there) */
function awayReason(u: { status: string; hireUnits: { hire: { number: string } }[]; repairs: { supplierName: string | null }[] }) {
  if (u.status === "lost") return "Marked lost";
  if (u.status === "retired") return "Retired";
  if (u.hireUnits.length) return `Out on ${u.hireUnits[0].hire.number}`;
  if (u.repairs.length) return `At ${u.repairs[0].supplierName ?? "a supplier"} for repair`;
  return null;
}

/** Everything a count's screen needs: what should be there, what's been found, and what's odd. */
export async function countView(countId: number) {
  const c = await prisma.rentalCount.findUnique({
    where: { id: countId },
    include: { site: { select: { id: true, name: true } }, location: { select: { id: true, name: true, code: true, site: { select: { name: true } } } }, startedBy: { select: { name: true } }, closedBy: { select: { name: true } },
      scans: { orderBy: { createdAt: "desc" }, include: { unit: { select: { id: true, barcode: true, status: true, product: { select: { name: true, category: true } } } }, location: { select: { name: true } }, fromLocation: { select: { name: true } }, scannedBy: { select: { name: true } } } } },
  });
  if (!c) return null;
  const inScope = await prisma.rentalUnit.findMany({ where: scopeWhere(c), select: UNIT_SELECT, orderBy: [{ location: "asc" }, { barcode: "asc" }] });
  const found = new Set(c.scans.map(s => s.unitId));
  // Expected: in what's being counted and not away, leaving out kit only there because this count moved it in
  const movedIn = new Set(c.scans.filter(s => !s.wasExpected).map(s => s.unitId));
  const expected = inScope.filter(u => !awayReason(u) && !movedIn.has(u.id));
  const missing = expected.filter(u => !found.has(u.id)).map(u => ({ id: u.id, barcode: u.barcode, status: u.status, location: u.location, product: u.product }));
  const away = inScope.filter(u => awayReason(u) && !found.has(u.id) && !movedIn.has(u.id)).map(u => ({ id: u.id, barcode: u.barcode, product: u.product, reason: awayReason(u)! }));
  const expectedIds = new Set(expected.map(u => u.id));
  const scans = c.scans.map(s => ({
    id: s.id, unitId: s.unitId, barcode: s.unit.barcode, product: s.unit.product, at: s.location?.name ?? null, movedFrom: s.fromLocationId ? (s.fromLocation?.name ?? "somewhere else") : null,
    inCase: s.inCaseId != null, note: s.note, by: s.scannedBy?.name ?? null, createdAt: s.createdAt, extra: !expectedIds.has(s.unitId),
  }));
  let result: unknown = null;
  try { result = c.result ? JSON.parse(c.result) : null; } catch { result = null; }
  return {
    count: { id: c.id, scope: c.scope, category: c.category, note: c.note, status: c.status, site: c.site, location: c.location, startedBy: c.startedBy?.name ?? null, closedBy: c.closedBy?.name ?? null, closedAt: c.closedAt, createdAt: c.createdAt, title: countTitle(c) },
    progress: { expected: expected.length, found: expected.length - missing.length, missing: missing.length, scanned: c.scans.length, moved: scans.filter(s => s.movedFrom).length, extra: scans.filter(s => s.extra).length },
    missing, away, scans, result,
  };
}

export function countTitle(c: { scope: string; category: string | null; site?: { name: string } | null; location?: { name: string; site?: { name: string } } | null }) {
  if (c.scope === "location") return c.location ? `${c.location.site ? `${c.location.site.name} · ` : ""}${c.location.name}` : "A place (removed)";
  if (c.scope === "site") return c.site ? c.site.name : "A site (removed)";
  if (c.scope === "category") return c.category ? `All ${c.category}` : "Kit with no category";
  return "Everything";
}

const LOST_BACK = "Was marked lost: now back in stock";

/** Scan during a count. A place's label sets where you are; a unit is counted (and moved there if
 *  the Hub had it elsewhere); a case counts everything packed in it. */
export async function countScan(count: CountRow, entityId: number, rawCode: unknown, placeRef: unknown, userId: number) {
  const code = cleanBarcode(rawCode);
  if (!code) return { ok: false as const, status: 400, message: "Scan a barcode" };
  if (code.startsWith(LOC_PREFIX)) {
    const place = await findPlace(entityId, code);
    if (place) return { ok: true as const, place, message: `Counting at ${place.site.name} · ${place.name}` };
  }
  const place = placeRef == null || placeRef === "" ? null : await findPlace(entityId, placeRef);
  if (placeRef != null && placeRef !== "" && !place) return { ok: false as const, status: 400, message: "That place isn't in use any more: pick where you're counting again" };
  const unit = await prisma.rentalUnit.findFirst({ where: { barcode: code, product: { entityId } }, select: { ...UNIT_SELECT, contents: { select: UNIT_SELECT } } });
  if (!unit) return { ok: false as const, status: 404, message: `Nothing here has the barcode ${code}` };
  const group = [{ u: unit, inCase: null as number | null }, ...(unit.product.isCase ? unit.contents.map(x => ({ u: x, inCase: unit.id })) : [])];
  const countId = count.id;
  const already = new Set((await prisma.rentalCountScan.findMany({ where: { countId, unitId: { in: group.map(g => g.u.id) } }, select: { unitId: true } })).map(s => s.unitId));
  if (already.has(unit.id)) return { ok: true as const, message: `${unit.product.name} ${unit.barcode} is already counted`, repeat: true };
  const notes: string[] = [];
  let moved = 0;
  for (const { u, inCase } of group) {
    if (already.has(u.id)) continue;
    const note: string[] = [];
    if (u.hireUnits.length) note.push(`Shows as out on ${u.hireUnits[0].hire.number}: check it in`);
    if (u.status === "lost") note.push(LOST_BACK);
    if (u.status === "retired") note.push("Is marked retired");
    const elsewhere = place && u.locationId !== place.id;
    // The scan is recorded first: a second scan at the same moment finds it and changes nothing (round 4 audit)
    const made = await prisma.rentalCountScan.create({ data: { countId, unitId: u.id, locationId: place?.id ?? u.locationId, fromLocationId: elsewhere ? u.locationId : null, inCaseId: inCase, wasExpected: inScopeNow(count, u), note: note.join(" · ") || null, scannedById: userId } })
      .catch((e: { code?: string }) => { if (e?.code === "P2002") return null; throw e; });
    if (!made) { if (u.id === unit.id) return { ok: true as const, message: `${unit.product.name} ${unit.barcode} is already counted`, repeat: true }; continue; }
    if (u.status === "lost") await prisma.rentalUnit.update({ where: { id: u.id }, data: { status: "available" } });
    if (elsewhere) { await putUnits([u.id], place); moved++; }
    if (note.length) notes.push(`${u.barcode}: ${note.join(" · ")}`);
  }
  const packed = group.length - 1;
  const message = `${unit.product.name} ${unit.barcode} counted${packed ? ` with ${packed} packed in it` : ""}${moved ? ` · ${moved === 1 && !packed ? "moved" : `${moved} moved`} here` : ""}`;
  return { ok: true as const, message, notes, moved };
}

/** Take a scan back (a mis-scan): the unit goes back to where the Hub had it. */
export async function undoScan(countId: number, unitId: number) {
  const s = await prisma.rentalCountScan.findUnique({ where: { countId_unitId: { countId, unitId } }, include: { fromLocation: { select: { id: true, name: true, archived: true, site: { select: { id: true, name: true, archived: true } } } } } });
  if (!s) return false;
  if (s.fromLocationId && s.fromLocation) await putUnits([unitId], s.fromLocation);
  // The scan brought a lost unit back: taking it back marks it lost again
  if (s.note?.includes(LOST_BACK)) await prisma.rentalUnit.updateMany({ where: { id: unitId, status: "available" }, data: { status: "lost" } });
  await prisma.rentalCountScan.delete({ where: { id: s.id } });
  return true;
}

/** Close a count: each missing unit is marked lost or left as it is, as the lead chose. */
export async function closeCount(countId: number, userId: number, decisions: Record<string, unknown>) {
  const v = await countView(countId);
  if (!v) return { ok: false as const, status: 404, message: "Not found" };
  const lost: number[] = [];
  const missing = v.missing.map(m => {
    const d = decisions[String(m.id)] === "lost" ? "lost" : "left";
    if (d === "lost") lost.push(m.id);
    return { unitId: m.id, barcode: m.barcode, product: m.product.name, location: m.location, decision: d };
  });
  if (lost.length) await prisma.rentalUnit.updateMany({ where: { id: { in: lost }, status: { in: ["available", "repair"] } }, data: { status: "lost" } });
  const result = { expected: v.progress.expected, found: v.progress.found, scanned: v.progress.scanned, moved: v.progress.moved, extra: v.progress.extra, missing };
  await prisma.rentalCount.update({ where: { id: countId }, data: { status: "closed", closedById: userId, closedAt: new Date(), result: JSON.stringify(result) } });
  return { ok: true as const, lost: lost.length, left: missing.length - lost.length };
}
