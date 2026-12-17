// PSG Rentals & Crew for client logins (stage 5, 27 Nov 2026): a client company's hires, the rate
// card, accepting a quote and asking for one. Clients never see internal notes, sub-hires, what
// kit costs us, or a quote the team hasn't sent them yet. A quote shows as it was last sent.
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { spaceLogoUrl } from "@/lib/entities";
import { hireTotals } from "@/lib/rentals";
import { notify } from "@/lib/clientPortal";
import type { SpaceTheme } from "@/lib/spaces";
import { forRateCard } from "@/lib/crewRates";
import { crewRatesFor } from "@/lib/crewRateAccess";

const ENTITY = { id: true, name: true, shortName: true, slug: true, color: true, logoMime: true, updatedAt: true, hasSpace: true, archived: true, address: true, phone: true, spaceKind: true } as const;

/** The rentals spaces clients can see the rate card of and ask for quotes from. */
export async function rentalCompanies() {
  return prisma.entity.findMany({ where: { spaceKind: "rentals", hasSpace: true, archived: false, slug: { not: null } }, select: ENTITY, orderBy: { sortOrder: "asc" } });
}
export const brandOf = (e: { id: number; name: string; shortName: string | null; slug: string | null; color: string | null; logoMime: string | null; updatedAt: Date } | null | undefined): SpaceTheme | null =>
  e && e.slug ? { id: e.id, name: e.name, shortName: e.shortName, slug: e.slug, color: e.color, logoUrl: spaceLogoUrl(e), kind: "rentals" } : null;

/** A hire is the client's to see once it's confirmed, or once a quote has been sent or they asked for it. */
export const clientCanSee = { OR: [{ status: { in: ["confirmed", "out", "returned"] } }, { status: "quote", OR: [{ quoteSentAt: { not: null } }, { requestedAt: { not: null } }] }] };

export async function clientHires(clientId: number) {
  return sentHires({ clientId, ...clientCanSee });
}

/** A hire by its final-price link (rentals website, 11 Dec 2026): as the client was last sent it, or null. */
export async function hireByToken(token: string) {
  return (await sentHires({ quoteToken: token, status: { not: "cancelled" }, quoteSentAt: { not: null } }))[0] ?? null;
}

async function sentHires(where: Prisma.RentalHireWhereInput) {
  const hires = await prisma.rentalHire.findMany({
    where,
    select: {
      id: true, number: true, title: true, status: true, clientName: true, clientEmail: true, clientAddress: true, outDate: true, returnDate: true,
      chargeDays: true, chargeWeeks: true, rateBasis: true, discountPct: true, dealPrice: true, vatRate: true, paymentTerms: true, customerPo: true, delivery: true, deliveryTo: true,
      validUntil: true, terms: true, quoteSentAt: true, createdAt: true, requestedAt: true, acceptedAt: true, acceptedBy: true,
      createdBy: { select: { name: true } }, production: { select: { name: true } },
      entity: { select: { name: true, hasSpace: true, slug: true, color: true, logoMime: true, updatedAt: true, address: true, phone: true, rentalTerms: true } },
      lines: { orderBy: { sortOrder: "asc" }, select: { quantity: true, dayRate: true, weekRate: true, unitPrice: true, discountPct: true, rateBasis: true, note: true, sectionId: true, product: { select: { name: true, category: true } } } },
      charges: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitPrice: true, sectionId: true, crewRole: true } }, // never what it costs us
      sections: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true } }, pdfDetail: true,
    },
    orderBy: { outDate: "desc" },
  });
  // A quote shows as it was last sent to them (3 Dec 2026): changes the team hasn't sent yet stay ours
  const sent = await prisma.rentalQuoteVersion.findMany({
    where: { hireId: { in: hires.filter(h => h.status === "quote").map(h => h.id) }, sentAt: { not: null } },
    orderBy: { number: "desc" }, select: { hireId: true, number: true, sentAt: true, snapshot: true },
  });
  const lastSent = new Map<number, (typeof sent)[number]>();
  for (const v of sent) if (!lastSent.has(v.hireId)) lastSent.set(v.hireId, v);
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  return hires.map(live => {
    const v = live.status === "quote" ? lastSent.get(live.id) : undefined;
    const h = v ? { ...live, ...asSent(v.snapshot), quoteSentAt: v.sentAt } : live;
    const t = hireTotals(h);
    // A requested quote isn't priced until the team sends it
    const priced = h.status !== "quote" || !!h.quoteSentAt;
    return {
      ...h, totals: priced ? { days: t.days, net: t.net, vat: t.vat, gross: t.gross, deal: t.deal, listNet: t.listNet } : null, priced,
      canAccept: h.status === "quote" && !!h.quoteSentAt && !h.acceptedAt && (!h.validUntil || new Date(h.validUntil) >= today),
      version: v?.number ?? null,
    };
  });
}

type Snap = {
  title: string; clientName: string | null; clientEmail: string | null; clientAddress?: string | null; outDate: string; returnDate: string; chargeDays: number | null; chargeWeeks?: number | null; rateBasis?: string | null; discountPct: number | null; dealPrice?: number | null; vatRate: number;
  paymentTerms: string | null; customerPo: string | null; delivery: string | null; deliveryTo: string | null; validUntil: string | null; terms: string | null; pdfDetail: string | null;
  production: { name: string } | null; createdBy: { name: string | null } | null;
  sections: { id: number; name: string; outDate: string | null; returnDate: string | null; chargeDays: number | null; chargeWeeks?: number | null }[];
  lines: { quantity: number; dayRate: number | null; weekRate: number | null; unitPrice: number | null; discountPct: number | null; rateBasis?: string | null; note: string | null; sectionId: number | null; product: { name: string; category: string | null } }[];
  charges: { description: string; quantity: number; unitPrice: number; sectionId: number | null; crewRole?: string | null }[];
};
/** A sent version's content in the shape the client sees: only what was on the quote, never our costs. */
function asSent(json: string) {
  const s = JSON.parse(json) as Snap;
  const d = (x: string | null | undefined) => (x ? new Date(x) : null);
  return {
    title: s.title, clientName: s.clientName, clientEmail: s.clientEmail, clientAddress: s.clientAddress ?? null, outDate: new Date(s.outDate), returnDate: new Date(s.returnDate), chargeDays: s.chargeDays, chargeWeeks: s.chargeWeeks ?? null, rateBasis: s.rateBasis ?? null, discountPct: s.discountPct, dealPrice: s.dealPrice ?? null, vatRate: s.vatRate,
    paymentTerms: s.paymentTerms, customerPo: s.customerPo, delivery: s.delivery, deliveryTo: s.deliveryTo, validUntil: d(s.validUntil), terms: s.terms, pdfDetail: s.pdfDetail,
    production: s.production ? { name: s.production.name } : null, createdBy: s.createdBy ? { name: s.createdBy.name } : null,
    sections: s.sections.map(x => ({ id: x.id, name: x.name, outDate: d(x.outDate), returnDate: d(x.returnDate), chargeDays: x.chargeDays, chargeWeeks: x.chargeWeeks ?? null })),
    lines: s.lines.map(l => ({ quantity: l.quantity, dayRate: l.dayRate, weekRate: l.weekRate, unitPrice: l.unitPrice, discountPct: l.discountPct, rateBasis: l.rateBasis ?? null, note: l.note, sectionId: l.sectionId, product: { name: l.product.name, category: l.product.category } })),
    charges: s.charges.map(c => ({ description: c.description, quantity: c.quantity, unitPrice: c.unitPrice, sectionId: c.sectionId, crewRole: c.crewRole ?? null })),
  };
}

/** PSG staff to tell about a client's request or acceptance: the space's people, else admins. */
export async function rentalStaff(entityId: number) {
  const home = await prisma.user.findMany({ where: { homeEntityId: entityId, role: { in: ["admin", "member"] } }, select: { id: true } });
  if (home.length) return home.map(u => u.id);
  return (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
}
export async function tellRentalStaff(hire: { id: number; entityId: number; createdById: number | null }, title: string, body: string | null) {
  const e = await prisma.entity.findUnique({ where: { id: hire.entityId }, select: { slug: true } });
  await notify([hire.createdById, ...(await rentalStaff(hire.entityId))], { title, body, link: e?.slug ? `/spaces/${e.slug}/hires?hire=${hire.id}` : null, kind: "rental_request" });
}

/** The rate card: kit with a day or week rate, by category, and crew roles with a client charge (no stock levels, no costs, no crew pay). */
export async function rateCard(entityId: number) {
  const [entity, products, crew] = await Promise.all([
    prisma.entity.findUnique({ where: { id: entityId }, select: ENTITY }),
    prisma.rentalProduct.findMany({
      where: { entityId, archived: false, OR: [{ dayRate: { not: null } }, { weekRate: { not: null } }], units: { some: { status: "available" } } },
      select: { id: true, name: true, category: true, manufacturer: true, model: true, dayRate: true, weekRate: true, weightKg: true, powerW: true, isCase: true },
      orderBy: { name: "asc" },
    }),
    crewRatesFor(entityId), // the one crew rate card (7 Dec 2026); forRateCard keeps only charges shown to clients
  ]);
  if (!entity) return null;
  return { company: { id: entity.id, name: entity.name, address: entity.address, phone: entity.phone, brand: brandOf(entity) }, products: products.filter(p => !p.isCase), crew: forRateCard(crew) };
}
