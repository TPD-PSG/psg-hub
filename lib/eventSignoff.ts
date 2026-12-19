// Events stage 2.4 (19 Dec 2026, mock-up "Safety and licensing" › Sign-off pack): everything the one-PDF pack for the
// SAG or venue needs — the event, its EMP, numbers per day, licences and dates, the booked suppliers' certificates
// and its site plans. The H&S pack's risk assessments and method statements come from the H&S export.
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { packStatus } from "@/lib/hsShowCore";
import { safetyJson } from "@/lib/eventSafety";
import { datesLine, typeLabel } from "@/lib/eventsCore";

export type SignoffSend = { at: string; to: string; by: string | null; plans: number };
export const SITE_PLAN = /site|plan|cad|drawing|map/i;

export async function signoffJson(eventId: number, productionId: number) {
  const [rec, safety, certRows, docs, pack] = await Promise.all([
    prisma.eventRecord.findUnique({ where: { id: eventId }, select: { eventType: true, liveStart: true, liveEnd: true, capacity: true, contactName: true, signoffSends: true, eventsLeadId: true,
      production: { select: { name: true, startDate: true, endDate: true, venue: true, venueRef: { select: { name: true, city: true } }, bdClient: { select: { name: true } } } } } }),
    safetyJson(eventId, productionId),
    prisma.eventBooking.findMany({ where: { eventRecordId: eventId, status: { not: "cancelled" }, supplierId: { not: null } }, select: { what: true, supplier: { select: { id: true, name: true, insuranceCover: true, insuranceExpiry: true, certificates: { select: { kind: true, reference: true, receivedAt: true, expiresAt: true, windLimitMph: true }, orderBy: { kind: "asc" } } } } } }),
    prisma.productionDocument.findMany({ where: { productionId }, select: { id: true, name: true, folder: true, mime: true }, orderBy: { name: "asc" } }),
    prisma.hsShowPack.findUnique({ where: { productionId }, select: { id: true, writtenAt: true, reviewedAt: true, counterAt: true } }),
  ]);
  if (!rec) return null;
  const lead = rec.eventsLeadId ? await prisma.user.findUnique({ where: { id: rec.eventsLeadId }, select: { name: true } }) : null;
  const p = rec.production;
  const seen = new Set<number>();
  const certs: { supplier: string; what: string; certificate: string; reference: string | null; received: string | null; expires: string | null; wind: number | null }[] = [];
  for (const b of certRows) {
    const s = b.supplier!;
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const whatFor = certRows.filter(x => x.supplier?.id === s.id).map(x => x.what).join("; ");
    if (s.insuranceCover || s.insuranceExpiry) certs.push({ supplier: s.name, what: whatFor, certificate: `Public liability${s.insuranceCover ? ` ${s.insuranceCover}` : ""}`, reference: null, received: s.insuranceExpiry ? "On file" : null, expires: s.insuranceExpiry?.toISOString() ?? null, wind: null });
    for (const c of s.certificates) certs.push({ supplier: s.name, what: whatFor, certificate: c.kind, reference: c.reference, received: c.receivedAt?.toISOString() ?? null, expires: c.expiresAt?.toISOString() ?? null, wind: c.windLimitMph });
    if (!s.certificates.length && !s.insuranceCover && !s.insuranceExpiry) certs.push({ supplier: s.name, what: whatFor, certificate: "None on file", reference: null, received: null, expires: null, wind: null });
  }
  return {
    event: {
      name: p.name, type: typeLabel(rec.eventType), client: p.bdClient?.name ?? null, contact: rec.contactName, lead: lead?.name ?? null, capacity: rec.capacity,
      place: p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue, dates: datesLine(p.startDate?.toISOString() ?? null, rec.liveStart?.toISOString() ?? null, rec.liveEnd?.toISOString() ?? null, p.endDate?.toISOString() ?? null),
    },
    emp: safety.emp.map(e => ({ title: e.title, status: e.show.label, note: e.note })),
    numbers: safety.numbers, wind: safety.wind,
    licences: safety.licences.map(l => ({ what: l.what, when: l.when, status: l.show.label, reference: l.reference })),
    certificates: certs,
    sitePlans: docs.filter(d => SITE_PLAN.test(`${d.folder} ${d.name}`)).map(d => ({ id: d.id, name: d.name, mime: d.mime })),
    pack: pack ? { id: pack.id, status: packStatus(pack as Parameters<typeof packStatus>[0]), countersigned: !!pack.counterAt } : null,
    sends: safeJson<SignoffSend[]>(rec.signoffSends, []),
  };
}
export type SignoffExport = NonNullable<Awaited<ReturnType<typeof signoffJson>>>;
