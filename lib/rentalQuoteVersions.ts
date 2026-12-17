// Quote versions (3 Dec 2026): each time a quote is sent to the client (or kept on purpose) the hire is
// saved as it stood, numbered v1, v2… on that hire. An old version can be seen, its PDF downloaded
// again, or the hire put back to it. Sending again with nothing changed doesn't make a new one.
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hireTotals } from "@/lib/rentals";
import { HIRE_INCLUDE } from "@/lib/rentalHires";

type Hire = NonNullable<Awaited<ReturnType<typeof loadHire>>>;
const loadHire = (id: number) => prisma.rentalHire.findUnique({ where: { id }, include: HIRE_INCLUDE });
const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);

/** What the client is quoted, and nothing else (internal notes and our costs don't count as a change). */
export function quoteContent(h: Hire) {
  const at = (sid: number | null | undefined) => (sid == null ? null : h.sections.findIndex(s => s.id === sid));
  return {
    title: h.title, clientName: h.clientName, clientEmail: h.clientEmail, outDate: day(h.outDate), returnDate: day(h.returnDate),
    chargeDays: h.chargeDays, discountPct: h.discountPct, vatRate: h.vatRate, paymentTerms: h.paymentTerms, customerPo: h.customerPo,
    delivery: h.delivery, deliveryTo: h.deliveryTo, validUntil: day(h.validUntil), terms: h.terms, pdfDetail: h.pdfDetail,
    sections: h.sections.map(s => [s.name, day(s.outDate), day(s.returnDate), s.chargeDays, ...(s.chargeWeeks != null ? [s.chargeWeeks] : [])]),
    lines: h.lines.map(l => [l.productId, l.quantity, l.dayRate, l.weekRate, l.unitPrice, l.discountPct, l.note, at(l.sectionId), ...(l.rateBasis ? [l.rateBasis] : [])]),
    charges: h.charges.map(c => [c.description, c.quantity, c.unitPrice, at(c.sectionId)]),
    // Week or day charging (6 Dec 2026): only when set, so hires from before it keep their fingerprint
    ...(h.rateBasis ? { rateBasis: h.rateBasis } : {}), ...(h.clientAddress ? { clientAddress: h.clientAddress } : {}), ...(h.chargeWeeks != null ? { chargeWeeks: h.chargeWeeks } : {}),
    ...(h.dealPrice != null ? { dealPrice: h.dealPrice } : {}), // a deal price (17 Dec 2026): only when set, so older fingerprints hold
  };
}
export const fingerprintOf = (h: Hire) => createHash("sha256").update(JSON.stringify(quoteContent(h))).digest("hex");

/** The hire as it stands, for a version's PDF and for going back to it. */
function snapshotOf(h: Hire, sentAt: Date | null) {
  return {
    number: h.number, title: h.title, status: "quote", clientId: h.clientId, clientName: h.clientName, clientEmail: h.clientEmail, clientAddress: h.clientAddress, productionId: h.productionId,
    outDate: h.outDate, returnDate: h.returnDate, chargeDays: h.chargeDays, chargeWeeks: h.chargeWeeks, rateBasis: h.rateBasis, discountPct: h.discountPct, dealPrice: h.dealPrice, vatRate: h.vatRate, paymentTerms: h.paymentTerms,
    customerPo: h.customerPo, delivery: h.delivery, deliveryTo: h.deliveryTo, validUntil: h.validUntil, terms: h.terms, pdfDetail: h.pdfDetail,
    quoteSentAt: sentAt, createdAt: h.createdAt, createdBy: h.createdBy, production: h.production, entity: h.entity,
    sections: h.sections, lines: h.lines, charges: h.charges,
  };
}

/**
 * Keep the hire as a version (sent = it's going to the client now). Nothing changed since the last
 * version: that one is used (and marked sent if it's being sent now) rather than a copy.
 */
export async function saveVersion(hireId: number, userId: number, o: { sent: boolean; note?: string | null }) {
  const h = await loadHire(hireId);
  if (!h) return null;
  const fingerprint = fingerprintOf(h);
  const now = new Date();
  const last = await prisma.rentalQuoteVersion.findFirst({ where: { hireId }, orderBy: { number: "desc" } });
  let version;
  if (last && last.fingerprint === fingerprint) {
    version = o.sent && !last.sentAt
      ? await prisma.rentalQuoteVersion.update({ where: { id: last.id }, data: { sentAt: now, snapshot: JSON.stringify(snapshotOf(h, now)), ...(o.note ? { note: o.note } : {}) } })
      : last;
  } else {
    const t = hireTotals({ ...h, lines: h.lines.map(l => ({ ...l, weightKg: l.product.weightKg })) });
    for (let attempt = 0; attempt < 3 && !version; attempt++) {
      const number = ((await prisma.rentalQuoteVersion.aggregate({ where: { hireId }, _max: { number: true } }))._max.number ?? 0) + 1;
      try {
        version = await prisma.rentalQuoteVersion.create({ data: {
          hireId, number, fingerprint, snapshot: JSON.stringify(snapshotOf(h, o.sent ? now : null)),
          netAmount: Math.round(t.net * 100) / 100, grossAmount: Math.round(t.gross * 100) / 100,
          sentAt: o.sent ? now : null, note: o.note ?? null, createdById: userId,
        } });
      } catch (e) {
        if ((e as { code?: string }).code !== "P2002") throw e; // numbered at the same moment: take the next
      }
    }
    if (!version) return null;
  }
  if (o.sent) await prisma.rentalHire.update({ where: { id: hireId }, data: { quoteSentAt: now } });
  return version;
}

/** Whether the hire has changed since its latest version (null: it has none). */
export function changedSince(h: Hire, versions: { number: number; fingerprint: string }[]) {
  const last = versions.reduce<{ number: number; fingerprint: string } | null>((a, v) => (!a || v.number > a.number ? v : a), null);
  return last ? last.fingerprint !== fingerprintOf(h) : null;
}
