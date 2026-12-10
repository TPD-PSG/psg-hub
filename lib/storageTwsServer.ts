// Storage, stage 6 (10 Dec 2026): server side of TWS asking for storage. TWS (a workshop space's staff)
// sees free spaces and asks; the storage team approves (a confirmed booking billed to TWS, so it's on the
// map and in the monthly recharge), offers another space, or declines.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { spaceMember } from "@/lib/spaceBoard";
import { cardRate, FIRM, SOFT } from "@/lib/storageBookingCore";
import { clashesFor, nextBookingNumber, storageRates, tellStorageTeam } from "@/lib/storageBookingServer";
import { TwsInputError, twsSpaceView, twsWeeks } from "@/lib/storageTwsCore";

export { TwsInputError };

/** A workshop space's staff (TWS): the only people who can ask. */
export async function twsMember(slug: string) {
  const m = await spaceMember(slug);
  if ("error" in m) return m;
  if (m.space.kind !== "workshop") return { error: NextResponse.json({ error: "Storage requests are for the workshop" }, { status: 404 }) };
  if (!m.staff) return { error: NextResponse.json({ error: "Workshop staff ask for storage" }, { status: 403 }) };
  return m;
}

export function twsError(e: unknown) {
  if (e instanceof TwsInputError) return NextResponse.json({ error: e.message }, { status: 400 });
  throw e;
}

/** Every space TWS could use (not planned, not out of use), as TWS may see it. */
export async function spacesForTws(when: { start: Date; end: Date } | null = null) {
  const [spaces, links] = await Promise.all([
    prisma.storageSpace.findMany({ where: { planned: false, outOfUse: false }, select: { id: true, code: true, kind: true, stackedOnId: true }, orderBy: { code: "asc" } }),
    prisma.storageBookingSpace.findMany({ where: { booking: { status: { in: [...FIRM, ...SOFT] } } }, select: { spaceId: true, booking: { select: { id: true, status: true, startDate: true, endDate: true, billTo: true } } } }),
  ]);
  return spaces.map(s => twsSpaceView(s, links.filter(l => l.spaceId === s.id).map(l => l.booking), when));
}

const REQUEST_SELECT = {
  id: true, status: true, wantsInside: true, startDate: true, endDate: true, forWhat: true, reply: true, createdAt: true, decidedAt: true,
  space: { select: { id: true, code: true, kind: true } }, offeredSpace: { select: { id: true, code: true, kind: true } },
  job: { select: { id: true, number: true, title: true } }, entity: { select: { id: true, name: true, shortName: true, slug: true } },
  requestedBy: { select: { id: true, name: true } }, decidedBy: { select: { name: true } },
  booking: { select: { id: true, number: true, status: true, spaces: { select: { weeklyRate: true, space: { select: { code: true, kind: true } } } } } },
} as const;

export const requestsForSpace = (entityId: number) =>
  prisma.storageTwsRequest.findMany({ where: { entityId }, select: REQUEST_SELECT, orderBy: { createdAt: "desc" }, take: 50 });
export const allTwsRequests = () =>
  prisma.storageTwsRequest.findMany({ select: REQUEST_SELECT, orderBy: [{ createdAt: "desc" }], take: 200 });
export const oneTwsRequest = (id: number) => prisma.storageTwsRequest.findUnique({ where: { id }, select: REQUEST_SELECT });

const longDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A space for TWS on those dates: a real, usable space with no firm booking then. */
async function checkSpace(spaceId: number, start: Date, end: Date) {
  const s = await prisma.storageSpace.findUnique({ where: { id: spaceId }, select: { id: true, code: true, kind: true, planned: true, outOfUse: true } });
  if (!s || s.planned || s.outOfUse) throw new TwsInputError("That space can't be used");
  const clash = await clashesFor([s.id], { startDate: start, endDate: end });
  if (clash.firm.length) throw new TwsInputError(`${s.code} is booked on some of those dates`);
  return s;
}

export async function createTwsRequest(entityId: number, userId: number, f: { spaceId: number | null; wantsInside: boolean; startDate: Date; endDate: Date; jobId: number | null; forWhat: string }) {
  if (f.spaceId) await checkSpace(f.spaceId, f.startDate, f.endDate);
  if (f.jobId && !(await prisma.job.count({ where: { id: f.jobId, entityId } }))) throw new TwsInputError("Pick one of your builds");
  const r = await prisma.storageTwsRequest.create({ data: { entityId, requestedById: userId, ...f }, select: REQUEST_SELECT });
  const what = r.space ? `${r.space.code}` : "an inside bay";
  await tellStorageTeam(`Storage request from ${r.entity.shortName ?? r.entity.name}`, `${what}, ${longDay(r.startDate)} to ${longDay(r.endDate)}: ${r.forWhat}`, "/storage/tws");
  return r;
}

/**
 * The storage team says yes: a confirmed booking billed to TWS on the space (the one asked for, or one
 * picked for an inside-bay request), at the rate card's weekly rate or the one given for inside spaces.
 */
export async function approveTwsRequest(id: number, byId: number | null, opts: { spaceId?: number | null; weeklyRate?: number | null; reply?: string | null }) {
  const r = await prisma.storageTwsRequest.findUnique({ where: { id }, select: { id: true, status: true, spaceId: true, offeredSpaceId: true, wantsInside: true, startDate: true, endDate: true, forWhat: true, requestedById: true, entityId: true, job: { select: { number: true } } } });
  if (!r) throw new TwsInputError("Not found");
  // An offer TWS takes is approved with the offered space; otherwise the one asked for, or (inside bay) the one picked
  const spaceId = r.status === "offered" ? r.offeredSpaceId : opts.spaceId ?? r.spaceId;
  if (r.status !== "waiting" && r.status !== "offered") throw new TwsInputError("That request has already been answered");
  if (!spaceId) throw new TwsInputError("Pick the space for it");
  if (r.status === "waiting" && r.spaceId && spaceId !== r.spaceId) throw new TwsInputError("To give a different space, offer it: TWS says yes first");
  const s = await checkSpace(spaceId, r.startDate, r.endDate);
  const rates = await storageRates();
  const rate = cardRate(s.kind, rates) ?? (opts.weeklyRate && opts.weeklyRate > 0 ? Math.round(opts.weeklyRate * 100) / 100 : null);
  if (rate === null) throw new TwsInputError(`${s.code} has no rate card price: give the weekly rate`);
  const weeks = twsWeeks(r.startDate, r.endDate);
  const now = new Date();
  const booking = await prisma.storageBooking.create({
    data: {
      number: await nextBookingNumber(), status: "confirmed", billTo: "tws", confirmedAt: now, createdById: byId,
      contactName: "TWS", forWhat: `${r.forWhat}${r.job ? ` (${r.job.number})` : ""}`.slice(0, 300),
      startDate: r.startDate, endDate: r.endDate, minWeeks: weeks, depositWeeks: 0, noticeWeeks: 0, discountPct: 0,
      staffRate: rates.staffRate, unloadStaff: 0, unloadHours: 0, loadOutStaff: 0, loadOutHours: 0,
      notes: "From a TWS storage request", spaces: { create: [{ spaceId: s.id, weeklyRate: rate }] },
    },
    select: { id: true, number: true },
  });
  await prisma.storageTwsRequest.update({ where: { id }, data: { status: "approved", spaceId: s.id, bookingId: booking.id, decidedById: byId, decidedAt: now, reply: opts.reply ?? undefined } });
  await notify([r.requestedById], { title: `Storage approved: ${s.code}`, body: `${longDay(r.startDate)} to ${longDay(r.endDate)}. Recharged to TWS at the internal rate.`, link: await requestLink(r.entityId) });
  return booking;
}

/** The storage team offers another space instead; TWS takes it or not. */
export async function offerTwsSpace(id: number, byId: number | null, spaceId: number, reply: string | null) {
  const r = await prisma.storageTwsRequest.findUnique({ where: { id }, select: { status: true, startDate: true, endDate: true, requestedById: true, entityId: true } });
  if (!r) throw new TwsInputError("Not found");
  if (r.status !== "waiting") throw new TwsInputError("Only a waiting request can be offered another space");
  const s = await checkSpace(spaceId, r.startDate, r.endDate);
  await prisma.storageTwsRequest.update({ where: { id }, data: { status: "offered", offeredSpaceId: s.id, reply, decidedById: byId, decidedAt: new Date() } });
  await notify([r.requestedById], { title: `Storage: PSG offered ${s.code} instead`, body: reply ?? "Take it or not on your storage page.", link: await requestLink(r.entityId) });
}

export async function declineTwsRequest(id: number, byId: number | null, reply: string) {
  const r = await prisma.storageTwsRequest.findUnique({ where: { id }, select: { status: true, requestedById: true, entityId: true } });
  if (!r) throw new TwsInputError("Not found");
  if (r.status !== "waiting" && r.status !== "offered") throw new TwsInputError("That request has already been answered");
  await prisma.storageTwsRequest.update({ where: { id }, data: { status: "declined", reply, decidedById: byId, decidedAt: new Date() } });
  await notify([r.requestedById], { title: "Storage request: not possible", body: reply, link: await requestLink(r.entityId) });
}

/** TWS takes the space PSG offered: approved on that space (decided by whoever offered it). */
export async function acceptTwsOffer(id: number, entityId: number) {
  const r = await prisma.storageTwsRequest.findFirst({ where: { id, entityId }, select: { status: true, decidedById: true, entity: { select: { shortName: true, name: true } }, offeredSpace: { select: { code: true } } } });
  if (!r) throw new TwsInputError("Not found");
  if (r.status !== "offered") throw new TwsInputError("There's no offer to take");
  const b = await approveTwsRequest(id, r.decidedById, {});
  await tellStorageTeam(`${r.entity.shortName ?? r.entity.name} took ${r.offeredSpace?.code ?? "the space"}`, `Booking ${b.number} is confirmed and recharged to TWS.`, "/storage/tws");
  return b;
}

/** TWS withdraws a request, or turns down the space offered. */
export async function withdrawTwsRequest(id: number, entityId: number) {
  const r = await prisma.storageTwsRequest.findFirst({ where: { id, entityId }, select: { status: true } });
  if (!r) throw new TwsInputError("Not found");
  if (r.status !== "waiting" && r.status !== "offered") throw new TwsInputError("That request has already been answered");
  await prisma.storageTwsRequest.update({ where: { id }, data: { status: "withdrawn" } });
}

async function requestLink(entityId: number) {
  const e = await prisma.entity.findUnique({ where: { id: entityId }, select: { slug: true } });
  return e?.slug ? `/spaces/${e.slug}/storage` : null;
}
