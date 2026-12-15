// Assets stage 9 (15 Dec 2026): the yearly stock check, a scan-round by location on a phone. Admins and the
// keepers start and close it; any staff scan. Missing items go to the company's keepers in Waiting on you
// until they're found or reported lost; in March, before the year end, a reminder if no check has started.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { keepersFor } from "@/lib/assetChecksCore";
import { keepers } from "@/lib/assetChecks";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";
import { CountInputError, countReminderDue, countResult, expectedGroup, samePlace, type CountResult } from "@/lib/assetCountCore";

export async function canRunCount(v: { userId: number | null; role: string }) {
  if (v.role === "admin") return true;
  return Object.values(await keepers()).flat().includes(v.userId ?? -1);
}

async function expectedFor(entityId: number | null) {
  const rows = await prisma.asset.findMany({
    where: { status: { in: ["in_use", "spare", "repair"] }, ...(entityId ? { entityId } : {}) },
    orderBy: { number: "asc" },
    select: { id: true, number: true, name: true, location: true, entityId: true, issues: { where: { returnedAt: null }, select: { personName: true } }, outs: { where: { backAt: null }, select: { site: true, production: { select: { name: true } } } } },
  });
  return rows.map(a => {
    const holder = a.issues[0]?.personName ?? null;
    const outOn = a.outs[0] ? a.outs[0].production?.name ?? a.outs[0].site ?? "a show" : null;
    return { id: a.id, number: a.number, name: a.name, location: a.location, entityId: a.entityId, holder, outOn, group: expectedGroup({ location: a.location, holder, outOn }) };
  });
}

export async function startCount(b: Record<string, unknown>, v: AssetViewer) {
  if (!(await canRunCount(v))) throw new CountInputError("Admins and the asset keepers start a stock check");
  if (await prisma.assetCount.count({ where: { status: "counting" } })) throw new CountInputError("A stock check is already going: finish that one first");
  const entityId = b.entityId ? Number(b.entityId) : null;
  if (entityId && !(await prisma.entity.findUnique({ where: { id: entityId }, select: { id: true } }))) throw new CountInputError("Pick the company");
  const name = (typeof b.name === "string" && b.name.trim() ? b.name.trim() : `Stock check ${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Europe/London" })}`).slice(0, 120);
  return prisma.assetCount.create({ data: { name, entityId, startedById: v.userId, startedByName: v.name } });
}

/** Scan an asset on the round at `location`; moveHere also changes where the Hub has it. */
export async function scanInCount(countId: number, b: Record<string, unknown>, v: AssetViewer) {
  const c = await prisma.assetCount.findUnique({ where: { id: countId } });
  if (!c) return null;
  if (c.status !== "counting") throw new CountInputError("That stock check is closed");
  const number = typeof b.number === "string" ? b.number.trim().replace(/^#/, "").split("/").pop()!.toUpperCase() : "";
  if (!number) throw new CountInputError("Scan or type an asset number");
  const a = await prisma.asset.findUnique({ where: { number }, select: { id: true, number: true, name: true, status: true, location: true, entityId: true } });
  if (!a) return { ok: false, number, message: "No asset with that number. If it's ours, add it to the register." };
  if (c.entityId && a.entityId !== c.entityId) return { ok: false, number, name: a.name, message: "That's the other company's: not in this check" };
  if (a.status === "disposed" || a.status === "moved") return { ok: false, number, name: a.name, message: `It's down as ${a.status === "moved" ? "moved to Kit and stock" : "disposed of"}: tell the office` };
  if (await prisma.assetCountScan.findUnique({ where: { countId_assetId: { countId, assetId: a.id } } })) return { ok: true, number, name: a.name, message: "Already counted" };
  const location = typeof b.location === "string" ? b.location.trim().slice(0, 160) || null : null;
  const wrong = !!location && !!a.location && !samePlace(location, a.location);
  const note = a.status === "lost" ? "Was down as lost or stolen" : null;
  await prisma.assetCountScan.create({ data: { countId, assetId: a.id, location, wasLocation: wrong ? a.location : null, note, scannedById: v.userId, scannedByName: v.name } });
  if (location && (b.moveHere === true || !a.location)) {
    await prisma.asset.update({ where: { id: a.id }, data: { location } });
    if (a.location) await logEvent(a.id, "moved", `Moved from ${a.location} to ${location} in the stock check`, v);
  }
  return {
    ok: true, number, name: a.name, wrongPlace: wrong && b.moveHere !== true ? a.location : null,
    message: a.status === "lost" ? "Counted. It was down as lost or stolen: open its lost or stolen report and mark it turned up" : wrong ? (b.moveHere === true ? `Counted, and moved here from ${a.location}` : `Counted. The Hub had it at ${a.location}`) : "Counted",
  };
}

/** The round: what's expected where, what's been found, and the progress. */
export async function countView(countId: number) {
  const c = await prisma.assetCount.findUnique({ where: { id: countId }, include: { scans: { select: { assetId: true, location: true, wasLocation: true, note: true, scannedAt: true, scannedByName: true } } } });
  if (!c) return null;
  const expected = await expectedFor(c.entityId);
  const seen = new Map(c.scans.map(s => [s.assetId, s]));
  const groups = new Map<string, { name: string; expected: number; found: number; items: { id: number; number: string; name: string; found: boolean; note: string | null }[] }>();
  for (const e of expected) {
    const g = groups.get(e.group) ?? { name: e.group, expected: 0, found: 0, items: [] };
    const s = seen.get(e.id);
    g.expected++; if (s) g.found++;
    g.items.push({ id: e.id, number: e.number, name: e.name, found: !!s, note: e.holder ? `with ${e.holder}` : e.outOn ? `on ${e.outOn}` : s?.wasLocation ? `found at ${s.location}` : null });
    groups.set(e.group, g);
  }
  const result = c.result ? (JSON.parse(c.result) as CountResult) : null;
  const missing = result ? await prisma.asset.findMany({ where: { id: { in: result.missing } }, select: { id: true, number: true, name: true, location: true, status: true } }) : [];
  return {
    count: { id: c.id, name: c.name, entityId: c.entityId, status: c.status, startedAt: c.startedAt, startedByName: c.startedByName, closedAt: c.closedAt, closedByName: c.closedByName },
    expected: expected.length, found: expected.filter(e => seen.has(e.id)).length,
    groups: [...groups.values()].sort((a, b) => a.name.localeCompare(b.name)),
    extra: c.scans.filter(s => !expected.some(e => e.id === s.assetId)).length,
    result, missing: missing.map(m => ({ ...m, found: seen.has(m.id) })),
  };
}

export async function closeCount(countId: number, v: AssetViewer) {
  if (!(await canRunCount(v))) throw new CountInputError("Admins and the asset keepers close a stock check");
  const c = await prisma.assetCount.findUnique({ where: { id: countId }, include: { scans: { select: { assetId: true, wasLocation: true } } } });
  if (!c) return null;
  if (c.status !== "counting") throw new CountInputError("It's already closed");
  const result = countResult(await expectedFor(c.entityId), c.scans);
  await prisma.assetCount.update({ where: { id: countId }, data: { status: "closed", closedAt: new Date(), closedByName: v.name, result: JSON.stringify(result) } });
  for (const id of result.missing) await logEvent(id, "count", `Not found in ${c.name}`, v);
  return result;
}

/** Found after the check closed: it comes off the missing list. */
export async function foundAfter(countId: number, assetId: number, v: AssetViewer) {
  const c = await prisma.assetCount.findUnique({ where: { id: countId }, select: { id: true, status: true, result: true, name: true } });
  if (!c || c.status !== "closed") return null;
  const missing = (JSON.parse(c.result ?? "{}") as CountResult).missing ?? [];
  if (!missing.includes(assetId)) throw new CountInputError("It wasn't missing");
  const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { location: true } });
  await prisma.assetCountScan.upsert({ where: { countId_assetId: { countId, assetId } }, update: {}, create: { countId, assetId, location: a?.location ?? null, note: "Found after the check", scannedById: v.userId, scannedByName: v.name } });
  await logEvent(assetId, "count", `Found after ${c.name}`, v);
  return c.id;
}

export async function countsList() {
  return prisma.assetCount.findMany({ orderBy: { id: "desc" }, take: 20, select: { id: true, name: true, entityId: true, status: true, startedAt: true, startedByName: true, closedAt: true, result: true } });
}

/** Waiting on you: missing items for their company's keepers (admins if none), and the March reminder. */
export async function countWaitingFor(userId: number, role: string) {
  if (role !== "admin" && role !== "member") return [];
  const items: { text: string; detail: string; href: string; at: string }[] = [];
  const [k, admins] = await Promise.all([keepers(), prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })]);
  const adminIds = admins.map(a => a.id);
  const isKeeper = role === "admin" || Object.values(k).flat().includes(userId);
  const since = new Date(Date.now() - 400 * 864e5);
  const closed = await prisma.assetCount.findMany({ where: { status: "closed", closedAt: { gte: since } }, select: { id: true, name: true, closedAt: true, result: true, scans: { select: { assetId: true } } } });
  for (const c of closed) {
    const r = JSON.parse(c.result ?? "{}") as CountResult;
    const found = new Set(c.scans.map(s => s.assetId));
    const ids = (r.missing ?? []).filter(id => !found.has(id));
    if (!ids.length) continue;
    const assets = await prisma.asset.findMany({ where: { id: { in: ids }, status: { in: ["in_use", "spare", "repair"] } }, select: { number: true, name: true, entityId: true, location: true } });
    for (const a of assets) {
      if (!keepersFor(a.entityId, k, adminIds).includes(userId)) continue;
      items.push({ text: `Missing in ${c.name}: ${a.number} ${a.name}`, detail: `${a.location ? `Should be at ${a.location}. ` : ""}Find it and mark it found, or report it lost.`, href: `/assets/count?c=${c.id}`, at: (c.closedAt ?? new Date()).toISOString() });
    }
  }
  if (isKeeper) {
    const last = await prisma.assetCount.findFirst({ orderBy: { startedAt: "desc" }, select: { startedAt: true } });
    const today = londonToday();
    if (countReminderDue(today, last?.startedAt)) items.push({ text: "Yearly stock check due before the March year end", detail: "Start it in Assets › Stock check and walk round each location with a phone", href: "/assets/count", at: `${today.slice(0, 4)}-03-01T09:00:00.000Z` });
  }
  return items;
}
