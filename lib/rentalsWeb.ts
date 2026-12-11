// The PSG website's Rentals pages (build plan 11 Dec 2026, stage 1): the public kit feed and the
// availability check the site reads. Only kit ticked "Show on the website" is in them; nothing about
// hires or clients, only how many are free. When ticked kit changes the website is asked to refresh
// (RENTALS_REVALIDATE_URLS, comma separated, with RENTALS_REVALIDATE_SECRET), like the careers feed.
import { prisma } from "@/lib/prisma";
import { ownedFor, hiresAround } from "@/lib/rentalAccess";
import { availability, hireNumberPrefix, nextHireNumber } from "@/lib/rentals";
import { tellRentalStaff } from "@/lib/rentalClients";
import { liveOffers } from "@/lib/rentalOffers";
import { vanPct } from "@/lib/rentalVans";
import { vanFits, vanLine } from "@/lib/rentalVansCore";
import { offerPctFor, offerPrice, showingOffer, ukToday } from "@/lib/rentalOffersCore";
import { WEB_DELIVERY, basketTitle, boxLines, guideBasis, guidePrice, isNewKit, uniqueSlug, webHireDays, type WebBasket } from "@/lib/rentalsWebCore";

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
  const [rows, owned, hired, offers] = await Promise.all([
    prisma.rentalProduct.findMany({ where: { entityId: space.id, archived: false, onWebsite: true }, orderBy: [{ category: "asc" }, { name: "asc" }], select: ITEM_SELECT }),
    ownedFor(space.id),
    // What everyone's hiring: kit on confirmed hires that went out in the last 30 days
    prisma.rentalHireLine.groupBy({ by: ["productId"], where: { hire: { entityId: space.id, status: { in: ["confirmed", "out", "returned"] }, outDate: { gte: since } } }, _sum: { quantity: true } }),
    liveOffers(space.id), // weekly offers (stage 4): approved ones not over yet
  ]);
  const today = ukToday();
  const ticked = new Set(rows.map(r => r.id));
  const popular = new Set(hired.filter(h => ticked.has(h.productId) && (h._sum.quantity ?? 0) > 0).sort((a, b) => (b._sum.quantity ?? 0) - (a._sum.quantity ?? 0)).slice(0, 8).map(h => h.productId));
  const now = new Date(), base = hubBase(origin);
  const items = rows.filter(r => r.webSlug).map(r => ({
    slug: r.webSlug!, name: r.name, category: r.category || "Other", folder: r.folder, make: r.manufacturer, model: r.model,
    spec: r.webSpec ?? "", inTheBox: boxLines(r.inTheBox), comesWith: r.accessories.map(a => ({ name: a.accessory.name, quantity: a.quantity })),
    photo: r.photoKey || r.photoData ? `${base}/api/rentals-web/photo/${r.webSlug}?v=${(r.photoAt ?? r.updatedAt).getTime()}` : null,
    dayRate: r.dayRate, weekRate: r.weekRate != null && r.weekRate > 0 ? r.weekRate : null,
    stock: owned.get(r.id) ?? 0, isNew: isNewKit(r.createdAt, now), popular: popular.has(r.id),
    // On offer: % off for hires going out and back between from and to (the site checks the dates too, so it ends by itself)
    offer: showingOffer(offers, r.id, today),
  }));
  const on = items.filter(i => i.offer);
  const offer = on.length ? { count: on.length, maxPct: Math.max(...on.map(i => i.offer!.pct)), from: on.map(i => i.offer!.from).sort()[0], to: on.map(i => i.offer!.to).sort().reverse()[0] } : null;
  return { space: { name: space.name }, items, offer };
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
  const [owned, hires, offers] = await Promise.all([ownedFor(space.id), hiresAround(space.id, from, to), liveOffers(space.id)]);
  const av = availability(owned, hires, from, to);
  const days = webHireDays(from, to);
  return rows.map(r => {
    const a = av.get(r.id);
    const stock = owned.get(r.id) ?? 0;
    const free = Math.max(0, a ? Math.min(...a.byDay.map(d => d.free)) : stock);
    const guide = guidePrice(days, r.dayRate, r.weekRate);
    // A weekly offer counts when these dates sit within its dates (stage 4)
    const offerPct = offerPctFor(offers, r.id, from, to);
    return { slug: r.webSlug!, stock, free, guide, basis: guideBasis(days, r.dayRate, r.weekRate), offerPct, offerGuide: guide != null && offerPct ? offerPrice(guide, offerPct) : null };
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

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * A basket sent from the website becomes a quote in the rentals space, marked as requested and From
 * the website, with each line at the item's rates (so its price matches the site's guide price) for
 * the office to check and price. Kit no longer on the website is refused. The rentals team is told.
 */
export async function createWebRequest(k: WebBasket, spaceSlug?: string | null) {
  const space = await webSpace(spaceSlug);
  if (!space) return { error: "Rentals aren't taking requests online just now", status: 503 as const };
  const products = await prisma.rentalProduct.findMany({
    where: { entityId: space.id, archived: false, onWebsite: true, webSlug: { in: k.items.map(i => i.slug) } },
    select: { id: true, name: true, webSlug: true, dayRate: true, weekRate: true },
  });
  const missing = k.items.filter(i => !products.some(p => p.webSlug === i.slug));
  if (missing.length) return { error: "Something in your basket is no longer on the website: remove it and send again", field: "items", status: 409 as const };
  const outDate = new Date(`${k.from}T00:00:00.000Z`), returnDate = new Date(`${k.to}T00:00:00.000Z`);
  const days = webHireDays(outDate, returnDate);
  // Weekly offers (stage 4): kit on an approved offer these dates sit within goes on at its % off
  const offers = await liveOffers(space.id);
  const lines = k.items.map((i, n) => {
    const p = products.find(x => x.webSlug === i.slug)!;
    const pct = offerPctFor(offers, p.id, outDate, returnDate), full = guidePrice(days, p.dayRate, p.weekRate);
    return { p, quantity: i.quantity, sortOrder: n, pct, guide: full != null ? offerPrice(full, pct) : null };
  });
  const offered = lines.filter(l => l.pct);
  // Stage 6: a van already going their way, at the delivery discount (the office prices delivery)
  let van: { id: number; line: string } | null = null;
  if (k.delivery === "van" && k.vanTripId) {
    const t = await prisma.rentalVanTrip.findFirst({ where: { id: k.vanTripId, active: true, day: { gte: ukToday() } } });
    if (!t) return { error: "That van isn't going any more. Pick another, or choose timed delivery.", status: 400 as const, field: "vanTripId" };
    if (!vanFits(t.day, k.from)) return { error: "That van gets there too early or too late for your dates. Pick another, or choose timed delivery.", status: 400 as const, field: "vanTripId" };
    van = { id: t.id, line: vanLine(t, await vanPct(space.id)) };
  }
  const guideTotal = lines.reduce((a, l) => a + (l.guide ?? 0) * l.quantity, 0);
  const onRequest = lines.filter(l => l.guide == null).map(l => l.p.name);
  // What they told us goes in our notes (never on the PDF): the office decides what's on the quote
  const notes = [
    `From the website${k.fromEmail ? " (Friday offers email)" : ""}: ${k.name}${k.company ? `, ${k.company}` : ""} · ${k.email}${k.phone ? ` · ${k.phone}` : ""}.`,
    k.show || k.venue ? `Show: ${k.show ?? "—"} · Venue: ${k.venue ?? "—"}.` : null,
    `Delivery: ${WEB_DELIVERY[k.delivery]}${van ? ` (${van.line})` : ""}${k.deliveryTo ? ` to ${k.deliveryTo.replace(/[.\s]+$/, "")}` : ""}.`,
    `Guide price shown on the website: ${gbp(guideTotal)} ex VAT for ${days} day${days === 1 ? "" : "s"}${onRequest.length ? ` (price on request: ${onRequest.join(", ")})` : ""}. Check availability and set the final price.`,
    offered.length ? `Weekly offer prices used: ${offered.map(l => `${l.p.name} ${l.pct}% off`).join(", ")}.` : null,
    k.offersOptIn ? "Ticked: send me the Friday offers." : null,
    k.notes ? `Their notes:\n${k.notes}` : null,
  ].filter(Boolean).join("\n\n");
  // The client company, if their email is one we know
  const client = await prisma.client.findFirst({ where: { billingEmail: k.email }, select: { id: true, name: true } }).catch(() => null);
  const year = outDate.getUTCFullYear();
  // The Friday email it came from (stage 5): the link token they arrived with, so the quote counts for it
  const offerEmailId = k.emailToken ? (await prisma.rentalEmailSend.findUnique({ where: { token: k.emailToken }, select: { emailId: true } }))?.emailId ?? null : null;
  // Ticked "send me the Friday offers" again after unsubscribing: back on the list
  if (k.offersOptIn) await prisma.rentalEmailOptOut.deleteMany({ where: { email: k.email } });
  let hire: { id: number; entityId: number; createdById: number | null; number: string } | null = null;
  // Numbered like the team's own hires, trying the next number if one is taken at the same moment
  for (let attempt = 0; attempt < 3 && !hire; attempt++) {
    const existing = (await prisma.rentalHire.findMany({ where: { number: { startsWith: hireNumberPrefix(year) } }, select: { number: true } })).map(h => h.number);
    try {
      hire = await prisma.rentalHire.create({
        data: {
          entityId: space.id, number: nextHireNumber(year, existing), title: basketTitle(k), status: "quote", requestedAt: new Date(),
          source: k.fromEmail ? "friday_email" : "website", offerEmailId, vanTripId: van?.id ?? null, contactPhone: k.phone, offersOptIn: k.offersOptIn,
          clientId: client?.id ?? null, clientName: client?.name ?? k.company ?? k.name, clientEmail: k.email, outDate, returnDate,
          // The site's guide price uses full weeks then days, as hires did before the week/day switch
          rateBasis: null,
          delivery: k.delivery === "collect" ? "collection" : "delivery", deliveryTo: k.deliveryTo, notes,
          lines: { create: lines.map(l => ({ productId: l.p.id, quantity: l.quantity, dayRate: l.p.dayRate, weekRate: l.p.weekRate, sortOrder: l.sortOrder, ...(l.pct ? { discountPct: l.pct, note: "Weekly offer" } : {}) })) },
        },
        select: { id: true, entityId: true, createdById: true, number: true },
      });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  if (!hire) return { error: "We couldn't log your request just now. Please try again in a moment.", status: 503 as const };
  await tellRentalStaff(hire, `Website quote request from ${k.company ?? k.name}`, `${hire.number} · ${k.from} to ${k.to} · guide ${gbp(guideTotal)}`).catch(() => null);
  return { number: hire.number };
}
