// Rentals website stage 4 (11 Dec 2026): weekly offers, with the database. The rules are in
// lib/rentalOffersCore.ts.
import { prisma } from "@/lib/prisma";
import { availability } from "@/lib/rentals";
import { hiresAround, ownedFor } from "@/lib/rentalAccess";
import { rentalStaff } from "@/lib/rentalClients";
import { notify } from "@/lib/clientPortal";
import { DEFAULT_SETTINGS, defaultOfferDates, quietness, suggestPct, ukToday, ukWeekdayOf, type OfferSettings } from "@/lib/rentalOffersCore";

const day = (s: string) => new Date(`${s}T00:00:00Z`);

export async function offerSettings(entityId: number): Promise<OfferSettings> {
  const s = await prisma.rentalOfferSettings.findUnique({ where: { entityId } });
  return s ? { quietPct: s.quietPct, veryQuietPct: s.veryQuietPct, autoFill: s.autoFill } : { ...DEFAULT_SETTINGS };
}

/** Approved offers whose last day hasn't gone, with their kit: for prices on the site and in quotes. */
export function liveOffers(entityId: number, now = new Date()) {
  return prisma.rentalOffer.findMany({
    where: { entityId, status: "approved", endsOn: { gte: day(ukToday(now)) } },
    select: { id: true, status: true, startsOn: true, endsOn: true, allPct: true, items: { select: { productId: true, pct: true } } },
  });
}

/**
 * The quiet kit for some dates, with the suggested % off: ticked (on the website) kit with units in
 * service, not archived. Quotes count as booked here too, so kit already pencilled isn't offered.
 */
export async function quietKit(entityId: number, from: string, to: string, settings?: OfferSettings) {
  const s = settings ?? (await offerSettings(entityId));
  const [rows, owned, hires] = await Promise.all([
    prisma.rentalProduct.findMany({ where: { entityId, archived: false, onWebsite: true }, select: { id: true } }),
    ownedFor(entityId), hiresAround(entityId, day(from), day(to)),
  ]);
  const av = availability(owned, hires, day(from), day(to));
  const out: { productId: number; pct: number; quietDays: number }[] = [];
  for (const r of rows) {
    const own = owned.get(r.id) ?? 0;
    const a = av.get(r.id);
    const byDay = a?.byDay ?? [];
    const q = a ? quietness(own, byDay) : { quietDays: 0, emptyDays: 0, days: 0 };
    // Nothing booked at all in those days: availability has no rows for it, so every day is empty
    const qq = a ? q : (() => { const n = Math.round((day(to).getTime() - day(from).getTime()) / 86_400_000) + 1; return { quietDays: n, emptyDays: n, days: n }; })();
    const pct = suggestPct(qq, own, s);
    if (pct != null) out.push({ productId: r.id, pct, quietDays: qq.quietDays });
  }
  return out;
}

/** Add the quiet kit to an offer (kit already on it is left as it is). Returns how many were added. */
export async function fillOffer(offerId: number) {
  const o = await prisma.rentalOffer.findUnique({ where: { id: offerId }, select: { entityId: true, startsOn: true, endsOn: true, allPct: true, items: { select: { productId: true } } } });
  if (!o) return 0;
  const have = new Set(o.items.map(i => i.productId));
  const quiet = (await quietKit(o.entityId, o.startsOn.toISOString().slice(0, 10), o.endsOn.toISOString().slice(0, 10))).filter(q => !have.has(q.productId));
  if (quiet.length) await prisma.rentalOfferItem.createMany({ data: quiet.map(q => ({ offerId, productId: q.productId, pct: q.pct, quietDays: q.quietDays })) });
  return quiet.length;
}

/**
 * The Thursday fill, from the daily job: in each rentals space (unless switched off), a draft offer
 * for the next 4 weeks from Friday, filled with the quiet kit, and the rentals team told to check and
 * approve it. Runs once a week: an offer starting that Friday already there means it's done.
 */
export async function thursdayOffers(now = new Date()) {
  const wd = ukWeekdayOf(now);
  if (wd !== 3) return { made: 0 };
  const { from, to } = defaultOfferDates(now);
  const spaces = await prisma.entity.findMany({ where: { hasSpace: true, spaceKind: "rentals", rentalProducts: { some: { onWebsite: true, archived: false } } }, select: { id: true, slug: true } });
  let made = 0;
  for (const sp of spaces) {
    const settings = await offerSettings(sp.id);
    if (!settings.autoFill) continue;
    if (await prisma.rentalOffer.findFirst({ where: { entityId: sp.id, startsOn: day(from) }, select: { id: true } })) continue;
    const quiet = await quietKit(sp.id, from, to, settings);
    const offer = await prisma.rentalOffer.create({ data: { entityId: sp.id, startsOn: day(from), endsOn: day(to), autoFilled: true,
      items: { create: quiet.map(q => ({ productId: q.productId, pct: q.pct, quietDays: q.quietDays })) } } });
    made++;
    const staff = await rentalStaff(sp.id);
    await notify(staff, { kind: "rental_request", title: `This week's offers are ready to check (${quiet.length} quiet item${quiet.length === 1 ? "" : "s"})`, body: "Add or remove kit, change the % off, then approve it so it shows on the website from Friday.", link: `/spaces/${sp.slug}/offers?offer=${offer.id}` }).catch(e => console.error("[offers] tell", e));
  }
  return { made };
}
