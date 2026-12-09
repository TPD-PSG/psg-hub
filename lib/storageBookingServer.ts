// Storage, stage 2 (9 Dec 2026): server side of bookings and quotes.
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { nextRef } from "@/lib/numberStart";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { BookingInputError, DEFAULT_RATES, FIRM, overlaps, parseRates, quoteData, RATES_KEY, SOFT, type Rates } from "@/lib/storageBookingCore";

export async function storageRates(): Promise<Rates> {
  const row = await prisma.setting.findUnique({ where: { key: RATES_KEY } });
  if (!row) return DEFAULT_RATES;
  try { return parseRates(JSON.parse(row.value)); } catch { return DEFAULT_RATES; }
}

export const BOOKING_SELECT = {
  id: true, number: true, status: true, clientId: true, opportunityId: true, productionId: true, contactName: true, contactEmail: true,
  forWhat: true, startDate: true, minWeeks: true, discountPct: true, depositWeeks: true, noticeWeeks: true, staffRate: true,
  unloadStaff: true, unloadHours: true, loadOutStaff: true, loadOutHours: true, notes: true, quoteSentAt: true, acceptedAt: true,
  acceptedBy: true, confirmedAt: true, liveAt: true, noticeGivenAt: true, endDate: true, createdAt: true,
  client: { select: { id: true, name: true, billingEmail: true } },
  opportunity: { select: { id: true, title: true } },
  production: { select: { id: true, name: true } },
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
