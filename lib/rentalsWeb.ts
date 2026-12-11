// The PSG website's Rentals pages (build plan 11 Dec 2026, stage 1): the public kit feed and the
// availability check the site reads. Only kit ticked "Show on the website" is in them; nothing about
// hires or clients, only how many are free. When ticked kit changes the website is asked to refresh
// (RENTALS_REVALIDATE_URLS, comma separated, with RENTALS_REVALIDATE_SECRET), like the careers feed.
import { prisma } from "@/lib/prisma";
import { ownedFor, hiresAround } from "@/lib/rentalAccess";
import { availability } from "@/lib/rentals";
import { boxLines, guideBasis, guidePrice, isNewKit, uniqueSlug, webHireDays } from "@/lib/rentalsWebCore";

/** The rentals space the website shows: ?space=<slug>, else RENTALS_WEB_SPACE, else the first rentals space. */
export async function webSpace(slug?: string | null) {
  const want = slug || process.env.RENTALS_WEB_SPACE || null;
  return prisma.entity.findFirst({
    where: { spaceKind: "rentals", hasSpace: true, ...(want ? { slug: want } : {}) },
    orderBy: { id: "asc" }, select: { id: true, name: true, slug: true },
  });
}

const ITEM_SELECT = {
  id: true, webSlug: true, name: true, category: true, folder: true, manufacturer: true, model: true, webSpec: true, inTheBox: true,
  dayRate: true, weekRate: true, photoAt: true, photoKey: true, photoData: true, createdAt: true, updatedAt: true,
  accessories: { where: { accessory: { archived: false } }, orderBy: { sortOrder: "asc" as const }, select: { quantity: true, accessory: { select: { name: true } } } },
} as const;

/** The base address of the Hub, for photo links the website can load. */
const hubBase = (origin?: string) => (process.env.NEXTAUTH_URL || process.env.APP_URL || origin || "").replace(/\/$/, "");

export async function rentalsFeed(spaceSlug?: string | null, origin?: string) {
  const space = await webSpace(spaceSlug);
  if (!space) return { space: null, items: [] };
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [rows, owned, hired] = await Promise.all([
    prisma.rentalProduct.findMany({ where: { entityId: space.id, archived: false, onWebsite: true }, orderBy: [{ category: "asc" }, { name: "asc" }], select: ITEM_SELECT }),
    ownedFor(space.id),
    // What everyone's hiring: kit on confirmed hires that went out in the last 30 days
    prisma.rentalHireLine.groupBy({ by: ["productId"], where: { hire: { entityId: space.id, status: { in: ["confirmed", "out", "returned"] }, outDate: { gte: since } } }, _sum: { quantity: true } }),
  ]);
  const ticked = new Set(rows.map(r => r.id));
  const popular = new Set(hired.filter(h => ticked.has(h.productId) && (h._sum.quantity ?? 0) > 0).sort((a, b) => (b._sum.quantity ?? 0) - (a._sum.quantity ?? 0)).slice(0, 8).map(h => h.productId));
  const now = new Date(), base = hubBase(origin);
  const items = rows.filter(r => r.webSlug).map(r => ({
    slug: r.webSlug!, name: r.name, category: r.category || "Other", folder: r.folder, make: r.manufacturer, model: r.model,
    spec: r.webSpec ?? "", inTheBox: boxLines(r.inTheBox), comesWith: r.accessories.map(a => ({ name: a.accessory.name, quantity: a.quantity })),
    photo: r.photoKey || r.photoData ? `${base}/api/rentals-web/photo/${r.webSlug}?v=${(r.photoAt ?? r.updatedAt).getTime()}` : null,
    dayRate: r.dayRate, weekRate: r.weekRate != null && r.weekRate > 0 ? r.weekRate : null,
    stock: owned.get(r.id) ?? 0, isNew: isNewKit(r.createdAt, now), popular: popular.has(r.id),
  }));
  return { space: { name: space.name }, items };
}
export type WebItem = Awaited<ReturnType<typeof rentalsFeed>>["items"][number];

/**
 * How many of each ticked item are free on every day from → to, and its guide price for those days.
 * Free counts confirmed and out hires only: quotes hold nothing (as in the Hub).
 */
export async function webAvailability(from: Date, to: Date, slugs: string[] | null, spaceSlug?: string | null) {
  const space = await webSpace(spaceSlug);
  if (!space) return [];
  const rows = await prisma.rentalProduct.findMany({
    where: { entityId: space.id, archived: false, onWebsite: true, webSlug: slugs ? { in: slugs } : { not: null } },
    select: { id: true, webSlug: true, dayRate: true, weekRate: true },
  });
  const [owned, hires] = await Promise.all([ownedFor(space.id), hiresAround(space.id, from, to)]);
  const av = availability(owned, hires, from, to);
  const days = webHireDays(from, to);
  return rows.map(r => {
    const a = av.get(r.id);
    const stock = owned.get(r.id) ?? 0;
    const free = Math.max(0, a ? Math.min(...a.byDay.map(d => d.free)) : stock);
    return { slug: r.webSlug!, stock, free, guide: guidePrice(days, r.dayRate, r.weekRate), basis: guideBasis(days, r.dayRate, r.weekRate) };
  });
}

/** Give ticked kit a web address if it has none yet (kept once given, so links don't break). */
export async function ensureWebSlugs(entityId: number, ids: number[]) {
  const need = await prisma.rentalProduct.findMany({ where: { id: { in: ids }, entityId, webSlug: null }, select: { id: true, name: true } });
  if (!need.length) return;
  const taken = new Set((await prisma.rentalProduct.findMany({ where: { webSlug: { not: null } }, select: { webSlug: true } })).map(r => r.webSlug!));
  for (const p of need) {
    const s = uniqueSlug(p.name, taken);
    taken.add(s);
    await prisma.rentalProduct.update({ where: { id: p.id }, data: { webSlug: s } });
  }
}

/** Ask the website to refresh its kit (after ticked kit changes). Fire and forget. */
export function pingRentalsSites() {
  const urls = (process.env.RENTALS_REVALIDATE_URLS ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const secret = process.env.RENTALS_REVALIDATE_SECRET;
  if (!urls.length || !secret) return;
  for (const url of urls) {
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` }, body: "{}", signal: AbortSignal.timeout(5000) })
      .catch(err => console.error("[rentals] website refresh failed", url, err?.message ?? err));
  }
}
