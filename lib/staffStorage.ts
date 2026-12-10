// Phone apps stage 7c (11 Dec 2026): storage for the PSG Hub app. Stored items use the Hub's own
// /api/storage routes; this is the one list the phone needs that the Hub had no route for.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import type { OfficeViewer } from "@/lib/staffOffice";
import { FIRM, SOFT, STATUS_LABEL, overlaps } from "@/lib/storageBookingCore";
import { KINDS, isKind } from "@/lib/storageCore";

/**
 * Phone apps stage 7c (11 Dec 2026): what storage is free for a period. Each real space (not a planned plot)
 * is Booked (a confirmed, live or notice-given booking overlaps), Pencilled (only a pencil or quote does),
 * Out of use, or Free, with the bookings that overlap. `to` null means from `from` and rolling on.
 */
export async function storageFree(v: OfficeViewer, from: Date, to: Date | null) {
  const u = await prisma.user.findUnique({ where: { id: v.id }, select: { permissions: true } });
  if (!canAccess(parsePerms(u?.permissions ?? null), "storage", v.role)) return null;
  const [spaces, links] = await Promise.all([
    prisma.storageSpace.findMany({ where: { planned: false }, select: { id: true, code: true, kind: true, outOfUse: true, outOfUseReason: true }, orderBy: { code: "asc" } }),
    prisma.storageBookingSpace.findMany({
      where: { booking: { status: { in: [...FIRM, ...SOFT] } } },
      select: { spaceId: true, booking: { select: { id: true, number: true, status: true, startDate: true, endDate: true, contactName: true, client: { select: { name: true } } } } },
    }),
  ]);
  const period = { id: 0, status: "", startDate: from, endDate: to };
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const rows = spaces.map(s => {
    const hits = links.filter(l => l.spaceId === s.id && overlaps(period, l.booking)).map(l => l.booking)
      .sort((a, b) => +a.startDate - +b.startDate);
    const state = s.outOfUse ? "out" : hits.some(b => FIRM.includes(b.status)) ? "booked" : hits.length ? "pencilled" : "free";
    return {
      id: s.id, code: s.code, kind: s.kind, kindLabel: isKind(s.kind) ? KINDS[s.kind].label : s.kind, state,
      outOfUseReason: s.outOfUse ? s.outOfUseReason : null,
      bookings: hits.map(b => ({ id: b.id, number: b.number, status: b.status, statusLabel: STATUS_LABEL[b.status] ?? b.status, firm: FIRM.includes(b.status), who: b.client?.name ?? b.contactName ?? null, startDate: day(b.startDate), endDate: day(b.endDate) })),
    };
  });
  return { from: day(from)!, to: day(to), spaces: rows };
}
