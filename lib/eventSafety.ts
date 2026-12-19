// Events stage 2.3 (19 Dec 2026, mock-up "Safety and licensing"): the EMP's parts, numbers per day, licences and
// dates, and the certificates of the suppliers booked for the event. Risk assessments and method statements stay in
// the production's H&S show pack (group 1–25 scale, competent person review, director countersign).
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { londonToday } from "@/lib/today";
import { certSummary, cleanEmp, cleanNumbers, empLabel, licenceWhen, LICENCE_STATUS, numbersSet, type LicenceStatus } from "@/lib/eventsCore";

/** The events lead, PM and directors keep safety and licensing; Finance look. */
export const canEditSafety = (r: string | null) => r === "lead" || r === "pm" || r === "director";

export async function safetyJson(eventId: number, productionId: number) {
  const [rec, licences, pack, bookings, incidents] = await Promise.all([
    prisma.eventRecord.findUnique({ where: { id: eventId }, select: { eventType: true, emp: true, safetyNumbers: true } }),
    prisma.eventLicence.findMany({ where: { eventRecordId: eventId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.hsShowPack.findUnique({ where: { productionId }, select: { id: true, counterAt: true, reviewedAt: true, _count: { select: { ras: true, methods: true } } } }),
    prisma.eventBooking.findMany({
      where: { eventRecordId: eventId, status: { not: "cancelled" }, supplierId: { not: null } },
      select: { supplier: { select: { id: true, name: true, insuranceExpiry: true, insuranceCover: true, certificates: { select: { kind: true, receivedAt: true, expiresAt: true, windLimitMph: true } } } } },
    }),
    prisma.incident.count({ where: { productionId } }),
  ]);
  const siteNames = new Map((await prisma.eventSite.findMany({ where: { eventRecordId: eventId }, select: { id: true, day: true, site: true } })).map(s => [s.id, `${s.site}, ${new Date(`${s.day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`]));
  const today = londonToday();
  const suppliers = new Map<number, NonNullable<(typeof bookings)[number]["supplier"]>>();
  for (const b of bookings) if (b.supplier) suppliers.set(b.supplier.id, b.supplier);
  const certificates = [...suppliers.values()].map(s => ({
    supplierId: s.id, supplier: s.name,
    kinds: [...s.certificates.map(c => c.kind), ...(s.insuranceExpiry || s.insuranceCover ? ["PLI"] : [])],
    status: certSummary(s.certificates, s.insuranceExpiry || s.insuranceCover ? { expiresAt: s.insuranceExpiry } : null, today),
  })).sort((a, b) => a.supplier.localeCompare(b.supplier));
  let wind: { mph: number; supplier: string } | null = null;
  for (const s of suppliers.values()) for (const c of s.certificates) if (c.windLimitMph && c.receivedAt && (!wind || c.windLimitMph < wind.mph)) wind = { mph: c.windLimitMph, supplier: s.name };

  const numbers = cleanNumbers(safeJson(rec?.safetyNumbers ?? null, {}));
  const auto = { ras: { count: pack?._count.ras ?? 0, signed: !!pack?.counterAt }, methods: pack?._count.methods ?? 0, wind, numbersSet: numbersSet(numbers) };
  const emp = cleanEmp(safeJson(rec?.emp ?? null, null), rec?.eventType ?? "outdoor").map(p => ({ ...p, show: empLabel(p, auto) }));
  return {
    emp, numbers, certificates, wind, incidents,
    pack: pack ? { id: pack.id, ras: pack._count.ras, methods: pack._count.methods, reviewed: !!pack.reviewedAt, countersigned: !!pack.counterAt } : null,
    licences: licences.map(l => ({ id: l.id, what: l.what, dateKind: l.dateKind, date: l.date, status: l.status, reference: l.reference, notes: l.notes, siteId: l.siteId, site: l.siteId ? siteNames.get(l.siteId) ?? null : null,
      when: licenceWhen(l.dateKind, l.date), show: LICENCE_STATUS[l.status as LicenceStatus] ?? { label: l.status, tone: null } })),
  };
}
