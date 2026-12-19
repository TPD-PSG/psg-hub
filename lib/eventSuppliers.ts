// Events stage 2.1 (19 Dec 2026, mock-ups "Suppliers and kit" and "Supplier directory"): the events supplier
// directory (the Hub's supplier register, with an events status and certificates) and each event's bookings.
// A booking's PO is a normal purchase order on the event's budget line, approved by Finance's limits.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { PO_STATUS } from "@/lib/poStatus";
import { bookingStatus, certSummary, isSupplierStatus } from "@/lib/eventsCore";

/** The events lead, PM and directors book suppliers and keep the directory; Finance look. */
export const canEditSuppliers = (r: string | null) => r === "lead" || r === "pm" || r === "director";

const certSelect = { id: true, kind: true, reference: true, receivedAt: true, expiresAt: true, windLimitMph: true, notes: true } as const;

/** The directory: every supplier on the events list, with rating, certificates and how many events used them. */
export async function supplierDirectory() {
  const list = await prisma.supplier.findMany({
    where: { eventsStatus: { not: null } },
    select: {
      id: true, name: true, category: true, eventsStatus: true, eventsWhat: true, contactName: true, email: true, phone: true, insuranceExpiry: true, insuranceCover: true,
      certificates: { select: certSelect, orderBy: { kind: "asc" } },
      ratings: { select: { score: true } },
      eventBookings: { where: { status: { not: "cancelled" } }, select: { eventRecordId: true } },
    },
    orderBy: { name: "asc" },
  });
  const today = londonToday();
  return list.map(s => ({
    id: s.id, name: s.name, category: s.category, status: s.eventsStatus, what: s.eventsWhat, contactName: s.contactName, email: s.email, phone: s.phone,
    insurance: { cover: s.insuranceCover, expiresAt: s.insuranceExpiry },
    certificates: s.certificates,
    rating: s.ratings.length ? Math.round((s.ratings.reduce((a, r) => a + r.score, 0) / s.ratings.length) * 10) / 10 : null, ratings: s.ratings.length,
    events: new Set(s.eventBookings.map(b => b.eventRecordId)).size,
    certs: certSummary(s.certificates, s.insuranceExpiry || s.insuranceCover ? { expiresAt: s.insuranceExpiry } : null, today),
  }));
}

/** Read the events fields of a supplier from a request body. */
export function readSupplierFields(body: Record<string, unknown>) {
  const out: { eventsStatus?: string | null; eventsWhat?: string | null } = {};
  if (body.status !== undefined) {
    if (body.status !== null && !isSupplierStatus(body.status)) return { error: "Choose a status" };
    out.eventsStatus = body.status as string | null;
  }
  if (body.what !== undefined) out.eventsWhat = typeof body.what === "string" && body.what.trim() ? body.what.trim().slice(0, 120) : null;
  return out;
}

/** Read a certificate from a request body. */
export function readCertificate(body: Record<string, unknown>, partial: boolean) {
  const out: { kind?: string; reference?: string | null; receivedAt?: Date | null; expiresAt?: Date | null; windLimitMph?: number | null; notes?: string | null } = {};
  if (body.kind !== undefined || !partial) {
    const k = typeof body.kind === "string" ? body.kind.trim().slice(0, 80) : "";
    if (!k) return { error: "Say what the certificate is" };
    out.kind = k;
  }
  const date = (v: unknown): Date | null | "bad" => (v === null || v === "" ? null : isNaN(new Date(String(v)).getTime()) ? "bad" : new Date(String(v)));
  for (const f of ["receivedAt", "expiresAt"] as const) if (body[f] !== undefined) { const d = date(body[f]); if (d === "bad") return { error: "That date doesn't look right" }; out[f] = d; }
  if (body.reference !== undefined) out.reference = typeof body.reference === "string" && body.reference.trim() ? body.reference.trim().slice(0, 120) : null;
  if (body.notes !== undefined) out.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;
  if (body.windLimitMph !== undefined) {
    const n = body.windLimitMph === null || body.windLimitMph === "" ? null : Math.round(Number(body.windLimitMph));
    if (n !== null && !(n > 0 && n < 200)) return { error: "Give the wind limit in mph" };
    out.windLimitMph = n;
  }
  return out;
}

/** An event's bookings, for its Suppliers and kit section, with the budget lines to cost them to. */
export async function bookingsJson(eventId: number, productionId: number) {
  const [rows, lines] = await Promise.all([
    prisma.eventBooking.findMany({
      where: { eventRecordId: eventId },
      include: { supplier: { select: { id: true, name: true, eventsStatus: true } }, quotes: { orderBy: [{ amount: "asc" }, { id: "asc" }] } },
      orderBy: [{ arriveAt: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.budgetLine.findMany({ where: { productionId }, select: { id: true, department: true, description: true, budgeted: true }, orderBy: [{ department: "asc" }, { id: "asc" }] }),
  ]);
  const poIds = rows.map(b => b.purchaseOrderId).filter((x): x is number => !!x);
  const pos = poIds.length ? await prisma.purchaseOrder.findMany({ where: { id: { in: poIds } }, select: { id: true, number: true, status: true } }) : [];
  return {
    budgetLines: lines,
    bookings: rows.map(b => {
      const po = pos.find(p => p.id === b.purchaseOrderId) ?? null;
      return {
        id: b.id, what: b.what, arriveAt: b.arriveAt, leaveAt: b.leaveAt, amount: b.amount, notes: b.notes, budgetLineId: b.budgetLineId, rawStatus: b.status,
        supplier: b.supplier ? { id: b.supplier.id, name: b.supplier.name, status: b.supplier.eventsStatus } : b.supplierName ? { id: null, name: b.supplierName, status: null } : null,
        quotes: b.quotes.map(q => ({ id: q.id, supplierId: q.supplierId, supplierName: q.supplierName, amount: q.amount, note: q.note, chosen: q.chosen, createdAt: q.createdAt })),
        po: po ? { id: po.id, number: po.number, status: po.status, label: PO_STATUS[po.status] ?? po.status } : null,
        status: bookingStatus({ status: b.status, purchaseOrderId: po && po.status !== "cancelled" ? po.id : null, quotes: b.quotes.length }),
      };
    }),
  };
}

/** Read a booking from a request body. */
export function readBooking(body: Record<string, unknown>, partial: boolean) {
  const out: { what?: string; supplierId?: number | null; supplierName?: string | null; arriveAt?: Date | null; leaveAt?: Date | null; amount?: number | null; status?: string; budgetLineId?: number | null; notes?: string | null } = {};
  if (body.what !== undefined || !partial) {
    const w = typeof body.what === "string" ? body.what.trim().slice(0, 200) : "";
    if (!w) return { error: "Say what's being booked" };
    out.what = w;
  }
  if (body.supplierId !== undefined) out.supplierId = body.supplierId === null || body.supplierId === "" ? null : Number(body.supplierId) || null;
  if (body.supplierName !== undefined) out.supplierName = typeof body.supplierName === "string" && body.supplierName.trim() ? body.supplierName.trim().slice(0, 120) : null;
  for (const f of ["arriveAt", "leaveAt"] as const) if (body[f] !== undefined) {
    if (body[f] === null || body[f] === "") out[f] = null;
    else { const d = new Date(String(body[f])); if (isNaN(d.getTime())) return { error: "That date doesn't look right" }; out[f] = d; }
  }
  if (body.amount !== undefined) {
    const n = body.amount === null || body.amount === "" ? null : Number(body.amount);
    if (n !== null && !(Number.isFinite(n) && n >= 0 && n < 1e8)) return { error: "Give the price in pounds" };
    out.amount = n;
  }
  if (body.status !== undefined) {
    if (!["to_book", "booked", "cancelled"].includes(String(body.status))) return { error: "Unknown status" };
    out.status = String(body.status);
  }
  if (body.budgetLineId !== undefined) out.budgetLineId = body.budgetLineId === null || body.budgetLineId === "" ? null : Number(body.budgetLineId) || null;
  if (body.notes !== undefined) out.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null;
  return out;
}
