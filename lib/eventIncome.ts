// Events stage 4.4 (19 Dec 2026): an event's income. The events lead, PM, Finance and directors keep it; whoever
// sees the Income section (Events › Set up › Access) reads it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { eventsRules } from "@/lib/eventSettings";
import { roleSees, type EventsRole } from "@/lib/eventsCore";
import { fundraiseByKind, incomeTotals, paperworkLine, papersNeeded, readPapers, sponsorShow, traderFee, TRADER_KINDS, FUNDRAISE_KINDS } from "@/lib/eventIncomeCore";

export const canEditIncome = (r: EventsRole | null) => r === "lead" || r === "pm" || r === "finance" || r === "director";

export async function loadIncome(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "income", await eventsRules())) return { error: NextResponse.json({ error: "Income isn't part of your events role" }, { status: 403 }) };
  if (edit && !canEditIncome(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PM, Finance and directors can change income" }, { status: 403 }) };
  return got;
}

export async function incomeJson(eventId: number, role: EventsRole | null) {
  const [e, sponsors, traders, lines] = await Promise.all([
    prisma.eventRecord.findUnique({ where: { id: eventId }, select: { eventType: true, fundraiseTarget: true } }),
    prisma.eventSponsor.findMany({ where: { eventRecordId: eventId }, orderBy: [{ createdAt: "asc" }], omit: { logoData: true } }),
    prisma.eventTrader.findMany({ where: { eventRecordId: eventId }, orderBy: [{ pitch: "asc" }, { createdAt: "asc" }] }),
    prisma.eventFundraise.findMany({ where: { eventRecordId: eventId }, orderBy: [{ createdAt: "asc" }] }),
  ]);
  return {
    canEdit: canEditIncome(role),
    charity: e?.eventType === "charity" || e?.eventType === "community" || lines.length > 0 || e?.fundraiseTarget != null,
    totals: incomeTotals(sponsors, traders, lines, e?.fundraiseTarget ?? null),
    sponsors: sponsors.map(s => ({ id: s.id, name: s.name, contact: s.contact, email: s.email, benefits: s.benefits, value: s.value, status: s.status, invoiceRef: s.invoiceRef, invoicedAt: s.invoicedAt, paidAt: s.paidAt, logoName: s.logoName, logoStatus: s.logoStatus, logoBy: s.logoBy, logoNote: s.logoNote, notes: s.notes, show: sponsorShow(s) })),
    traders: traders.map(t => ({ id: t.id, name: t.name, kind: t.kind, kindLabel: TRADER_KINDS[t.kind as keyof typeof TRADER_KINDS] ?? "Other", contact: t.contact, email: t.email, pitch: t.pitch, size: t.size, fee: t.fee, percent: t.percent, gas: t.gas, status: t.status, notes: t.notes, feeLabel: traderFee(t), papers: readPapers(t.paperwork), needed: papersNeeded(t), paperwork: paperworkLine(t) })),
    fundraising: lines.map(l => ({ id: l.id, kind: l.kind, kindLabel: FUNDRAISE_KINDS[l.kind as keyof typeof FUNDRAISE_KINDS] ?? "Other", label: l.label, donor: l.donor, winner: l.winner, amount: l.amount, paid: l.paid })),
    byKind: fundraiseByKind(lines),
  };
}
