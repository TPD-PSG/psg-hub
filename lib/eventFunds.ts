// Events stage 4.1 (19 Dec 2026): client funds. The events lead, Finance and directors keep them (as Access in Set
// up says who sees the section); the client approves supplier invoices over the event's limit (stage 4.2 adds their
// own button; until then the team record their approval and how it came). Nothing goes to Sage for now.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { eventsRules } from "@/lib/eventSettings";
import { roleSees, type EventsRole } from "@/lib/eventsCore";
import { saveFile } from "@/lib/storage";
import { londonToday } from "@/lib/today";
import { CALL_STATUS, DEFAULT_FUND_LIMIT, callDue, fundStatement, fundTotals, payLabel, reconciliation, type CallStatus } from "@/lib/eventFundsCore";

export const canEditFunds = (r: EventsRole | null) => r === "lead" || r === "finance" || r === "director";
const FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function loadFunds(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "funds", await eventsRules())) return { error: NextResponse.json({ error: "Client funds aren't part of your events role" }, { status: 403 }) };
  if (edit && !canEditFunds(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, Finance and directors can change client funds" }, { status: 403 }) };
  return got;
}

/** An invoice or receipt: { name, dataUrl } as a PDF or picture, 10 MB at most. */
export function readFundFile(raw: unknown): { error: string } | { name: string; mime: string; buffer: Buffer } | null {
  if (raw == null) return null;
  const f = raw as { name?: unknown; dataUrl?: unknown };
  const m = typeof f.dataUrl === "string" ? /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(f.dataUrl) : null;
  if (!m || !FILE_TYPES.has(m[1])) return { error: "Invoices and receipts need to be a PDF or a picture" };
  const buffer = Buffer.from(m[2], "base64");
  if (buffer.length > 10 * 1024 * 1024) return { error: "That file is too big (10 MB at most)" };
  return { name: (typeof f.name === "string" && f.name.trim() ? f.name.trim() : "document").slice(0, 120), mime: m[1], buffer };
}
export async function saveFundFile(paymentId: number, kind: "invoice" | "receipt", f: { name: string; mime: string; buffer: Buffer }) {
  const saved = await saveFile("event-funds", f.name, f.buffer, f.mime);
  return prisma.eventFundFile.create({ data: { paymentId, kind, name: f.name, mime: f.mime, fileKey: saved.key, data: saved.base64 ?? "" } });
}

export async function fundsJson(eventId: number, role: EventsRole | null) {
  const [e, calls, pays, bookings] = await Promise.all([
    prisma.eventRecord.findUnique({ where: { id: eventId }, select: { fundLimit: true, fundSignedOffAt: true, fundSignedOffBy: true, liveEnd: true, liveStart: true, production: { select: { endDate: true } } } }),
    prisma.eventFundCall.findMany({ where: { eventRecordId: eventId }, orderBy: [{ createdAt: "asc" }] }),
    prisma.eventFundPayment.findMany({ where: { eventRecordId: eventId }, orderBy: [{ createdAt: "asc" }], include: { files: { select: { id: true, kind: true, name: true } } } }),
    prisma.eventBooking.findMany({ where: { eventRecordId: eventId, status: { not: "cancelled" } }, select: { supplierId: true, supplierName: true, what: true, supplier: { select: { name: true } } } }),
  ]);
  const today = londonToday();
  const totals = fundTotals(calls, pays);
  const ended = (() => { const end = e?.production.endDate ?? e?.liveEnd ?? e?.liveStart; return !!end && end.toISOString().slice(0, 10) < today; })();
  const suppliers = [...new Map(bookings.map(b => [b.supplierId ? `s${b.supplierId}` : `n${b.supplierName ?? b.what}`, { supplierId: b.supplierId, name: b.supplier?.name ?? b.supplierName ?? "", what: b.what }])).values()].filter(s => s.name);
  return {
    canEdit: canEditFunds(role), canSetLimit: role === "lead" || role === "director",
    limit: e?.fundLimit ?? DEFAULT_FUND_LIMIT, totals, ended,
    statement: fundStatement(calls, pays),
    calls: calls.map(c => ({ id: c.id, label: c.label, amount: c.amount, dueKind: c.dueKind, dueDate: c.dueDate, due: callDue(c), status: c.status, show: CALL_STATUS[c.status as CallStatus] ?? CALL_STATUS.draft, receivedAt: c.receivedAt, receivedAmount: c.receivedAmount, reference: c.reference })),
    payments: pays.map(p => ({ id: p.id, kind: p.kind, supplierId: p.supplierId, payee: p.payee, what: p.what, reference: p.reference, amount: p.amount, dueDate: p.dueDate, status: p.status, show: payLabel(p, today), clientOkAt: p.clientOkAt, clientOkBy: p.clientOkBy, paidAt: p.paidAt, paidRef: p.paidRef, notes: p.notes, files: p.files })),
    reconciliation: reconciliation(totals, pays, !!e?.fundSignedOffAt),
    signedOff: e?.fundSignedOffAt ? { at: e.fundSignedOffAt, by: e.fundSignedOffBy } : null,
    suppliers,
  };
}
