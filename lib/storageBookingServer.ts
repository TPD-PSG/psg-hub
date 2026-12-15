// Storage, stage 2 (9 Dec 2026): server side of bookings and quotes.
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { nextRef } from "@/lib/numberStart";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { BookingInputError, DEFAULT_RATES, depositState, FIRM, invoicePaid, money, mustClearBy, overlaps, parseRates, quoteData, RATES_KEY, SOFT, staffCost, type Rates } from "@/lib/storageBookingCore";
import { logInvoice } from "@/lib/invoiceHistory";
import { isKind, KINDS } from "@/lib/storageCore";

export async function storageRates(): Promise<Rates> {
  const row = await prisma.setting.findUnique({ where: { key: RATES_KEY } });
  if (!row) return DEFAULT_RATES;
  try { return parseRates(JSON.parse(row.value)); } catch { return DEFAULT_RATES; }
}

export const BOOKING_SELECT = {
  id: true, number: true, status: true, billTo: true, clientId: true, opportunityId: true, productionId: true, contactName: true, contactEmail: true,
  forWhat: true, startDate: true, minWeeks: true, discountPct: true, depositWeeks: true, noticeWeeks: true, staffRate: true,
  unloadStaff: true, unloadHours: true, loadOutStaff: true, loadOutHours: true, notes: true, quoteSentAt: true, acceptedAt: true,
  acceptedBy: true, confirmedAt: true, liveAt: true, noticeGivenAt: true, endDate: true, createdAt: true,
  depositClearedAt: true, depositClearedBy: true, depositWarnedAt: true,
  depositInvoice: { select: { id: true, number: true, status: true, netAmount: true, vatAmount: true, paidAmount: true, paidAt: true, dueDate: true, voidedAt: true } },
  client: { select: { id: true, name: true, billingEmail: true } },
  opportunity: { select: { id: true, title: true } },
  production: { select: { id: true, name: true, logoUrl: true } },
  logoAt: true, logoName: true, // own logo (15 Dec 2026)
  createdBy: { select: { id: true, name: true } },
  spaces: { select: { spaceId: true, weeklyRate: true, space: { select: { id: true, code: true, kind: true, stackedOnId: true } } }, orderBy: { space: { code: "asc" } } },
} as const;

export async function nextBookingNumber() {
  const year = new Date().getUTCFullYear();
  const used = (await prisma.storageBooking.findMany({ select: { number: true } })).map(b => b.number);
  return nextRef("ST", year, 3, used);
}

export const newToken = () => crypto.randomBytes(24).toString("base64url");

/**
 * Other bookings on these spaces whose dates overlap: firm ones block a firm booking (confirm, live),
 * pencils only warn. Returns the clash lines.
 */
export async function clashesFor(spaceIds: number[], me: { id?: number; startDate: Date; endDate: Date | null }) {
  const others = await prisma.storageBookingSpace.findMany({
    where: { spaceId: { in: spaceIds }, booking: { id: me.id ? { not: me.id } : undefined, status: { in: [...FIRM, ...SOFT] } } },
    select: { space: { select: { code: true } }, booking: { select: { id: true, number: true, status: true, startDate: true, endDate: true, client: { select: { name: true } }, contactName: true } } },
  });
  const hit = others.filter(o => overlaps({ id: 0, status: "", startDate: me.startDate, endDate: me.endDate }, o.booking));
  const line = (o: (typeof hit)[number]) => `${o.space.code} is ${FIRM.includes(o.booking.status) ? "booked" : "pencilled"} on ${o.booking.number} (${o.booking.client?.name ?? o.booking.contactName ?? "no client"})`;
  return { firm: hit.filter(o => FIRM.includes(o.booking.status)).map(line), soft: hit.filter(o => SOFT.includes(o.booking.status)).map(line) };
}

/** Admins and staff with Storage hear about quotes accepted. */
export async function tellStorageTeam(title: string, body: string, link: string) {
  const people = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, role: true, permissions: true } });
  const ids = people.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "storage", u.role)).map(u => u.id);
  await notify(ids, { title, body, link });
}

export function bookingError(e: unknown) {
  if (e instanceof BookingInputError) return NextResponse.json({ error: e.message }, { status: 400 });
  throw e;
}

/** The quote as the client sees it by its link or in their login: nothing internal. */
export async function quoteView(where: { quoteToken: string } | { id: number }) {
  const b = await prisma.storageBooking.findFirst({ where, select: BOOKING_SELECT });
  return b ? quoteData(b, await storageRates()) : null;
}

/** A client's storage bookings (quotes sent and on), each as the client sees it, with its id for accepting. */
export async function clientStorage(clientId: number) {
  const ids = await prisma.storageBooking.findMany({ where: { clientId, status: { notIn: ["pencil", "cancelled"] } }, select: { id: true }, orderBy: { startDate: "desc" } });
  return (await Promise.all(ids.map(async b => ({ id: b.id, quote: (await quoteView({ id: b.id }))! })))).filter(x => x.quote);
}

// ── Deposits (stage 3, 9 Dec 2026) ───────────────────────────────────────────────────────────────
const r2 = (n: number) => Math.round(n * 100) / 100;
const longDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** PSG's own company (the deposit invoice is PSG's), or none if it isn't set up: Finance picks it. */
async function psgEntityId() {
  const e = await prisma.entity.findFirst({ where: { name: { startsWith: "Production Solutions" } }, select: { id: true }, orderBy: { id: "asc" } });
  return e?.id ?? null;
}

/** People who should hear about money: admins and staff with Finance. */
async function financePeople() {
  const people = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, role: true, permissions: true } });
  return people.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "finance", u.role)).map(u => u.id);
}

type ForInvoice = { id: number; number: string; billTo?: string; startDate: Date; depositWeeks: number; discountPct: number; staffRate: number; unloadStaff: number; unloadHours: number;
  forWhat: string | null; contactName: string | null; client: { id: number; name: string } | null; production: { id: number; name: string } | null;
  spaces: { weeklyRate: number; space: { code: string; kind: string } }[] };

/**
 * Confirming a booking (stage 3): a draft sales invoice in Finance for the deposit weeks and the
 * unloading staff, due the working day before the start. Nothing to invoice: none raised.
 */
export async function raiseDepositInvoice(b: ForInvoice, byId: number | null) {
  if (b.billTo && b.billTo !== "client") return null; // TWS and PSG Rentals: no deposit, billed (or not) in the run
  const rates = await storageRates();
  const m = money({ rates: b.spaces.map(s => s.weeklyRate), discountPct: b.discountPct, minWeeks: 1, depositWeeks: b.depositWeeks, staffRate: b.staffRate, minCallHours: rates.minCallHours, unloadStaff: b.unloadStaff, unloadHours: b.unloadHours, loadOutStaff: 0, loadOutHours: 0 });
  const lines: { description: string; quantity: number; unitPrice: number }[] = [];
  const spaces = b.spaces.map(s => `${s.space.code} ${isKind(s.space.kind) ? KINDS[s.space.kind].short : s.space.kind}`).join(", ");
  if (b.depositWeeks > 0 && m.weekly > 0) lines.push({ description: `Storage deposit: ${b.depositWeeks} weeks of storage (${spaces}${b.discountPct ? `, ${b.discountPct}% long-term discount` : ""}) from ${longDay(b.startDate)}`, quantity: b.depositWeeks, unitPrice: m.weekly });
  const unload = staffCost(b.unloadStaff, b.unloadHours, b.staffRate, rates.minCallHours);
  if (unload > 0) lines.push({ description: `Unloading in: ${b.unloadStaff} staff × ${Math.max(b.unloadHours, rates.minCallHours)} hours at £${b.staffRate.toFixed(2)} an hour`, quantity: 1, unitPrice: unload });
  if (!lines.length) return null;
  const net = r2(lines.reduce((t, l) => t + l.quantity * l.unitPrice, 0));
  const inv = await prisma.companyInvoice.create({
    data: {
      type: "sales", status: "draft", reference: b.number, party: b.client?.name ?? b.contactName ?? "Client to fill in", clientId: b.client?.id ?? null,
      description: `Storage ${b.number}: deposit${unload ? " and unloading staff" : ""}`, production: b.production?.name ?? null, productionId: b.production?.id ?? null,
      netAmount: net, vatAmount: r2(net * 0.2), issueDate: null, dueDate: mustClearBy(b.startDate), entityId: await psgEntityId(),
      forWhat: `Storage booking ${b.number}${b.forWhat ? ` · ${b.forWhat}` : ""}`,
      notes: `Must be paid before ${longDay(b.startDate)}: items can't go into storage until the deposit has cleared.`,
      lines: { create: lines.map((l, i) => ({ ...l, vatRate: 20, sortOrder: i })) },
    },
    select: { id: true },
  });
  await logInvoice(inv.id, "created", byId, { detail: `Draft raised from storage booking ${b.number} when it was confirmed` });
  await notify(await financePeople(), { title: `Storage deposit to invoice: ${b.number}`, body: `${b.client?.name ?? b.contactName ?? "Client"} · £${(net * 1.2).toFixed(2)} inc VAT, due ${longDay(mustClearBy(b.startDate))}`, link: "/finance", kind: "invoice_due" });
  return inv.id;
}

/** Deposits whose invoice has been paid in full show as cleared (the day it was paid). */
export async function syncDeposits() {
  const waiting = await prisma.storageBooking.findMany({
    where: { depositClearedAt: null, depositInvoiceId: { not: null }, status: { in: ["confirmed", "live", "ending"] } },
    select: { id: true, depositInvoice: { select: { netAmount: true, vatAmount: true, paidAmount: true, paidAt: true, status: true, voidedAt: true } } },
  });
  for (const b of waiting) {
    if (!invoicePaid(b.depositInvoice)) continue;
    await prisma.storageBooking.updateMany({ where: { id: b.id, depositClearedAt: null }, data: { depositClearedAt: b.depositInvoice!.paidAt ?? new Date(), depositClearedBy: "Invoice paid" } });
  }
}

/**
 * The hourly check: pick up paid deposits, and tell the storage team once when a deposit has 4 weeks
 * or less left and the booking carries on past it (the storage run bills from then).
 */
export async function runStorageDeposits(today = new Date()) {
  await syncDeposits();
  const on = await prisma.storageBooking.findMany({
    where: { status: { in: ["confirmed", "live", "ending"] }, depositWarnedAt: null, depositWeeks: { gt: 0 } },
    select: { id: true, number: true, status: true, startDate: true, depositWeeks: true, endDate: true, depositClearedAt: true, client: { select: { name: true } }, contactName: true },
  });
  let warned = 0;
  for (const b of on) {
    const d = depositState(b, today);
    if (!d.runsOutSoon && !d.runOut) continue;
    const claimed = await prisma.storageBooking.updateMany({ where: { id: b.id, depositWarnedAt: null }, data: { depositWarnedAt: today } });
    if (!claimed.count) continue;
    warned++;
    await tellStorageTeam(`Storage deposit running out: ${b.number}`, `${b.client?.name ?? b.contactName ?? "Client"}: the deposit covers to ${longDay(new Date(d.coversTo!))}. After that it's billed monthly in the storage run.`, `/storage/bookings/${b.id}`);
  }
  return { warned };
}
