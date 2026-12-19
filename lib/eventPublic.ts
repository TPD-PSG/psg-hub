// Events stage 3.7 (19 Dec 2026): the public info page for an event, at /event-info/<code>, until Fieldguide is live.
// The events lead, PMs and directors write it; only published parts show, and only once the page is switched on.
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { datesLine } from "@/lib/eventsCore";
import { cardRows, publicView, readInfo, type PublicInfo } from "@/lib/eventPublicCore";

export const newPublicCode = () => randomBytes(9).toString("base64url");
const MAP_MIME = /^(image\/(png|jpeg|webp|gif)|application\/pdf)$/;

/** Site plans the page can show: images and PDFs in the event's documents. */
export const mapDocs = (productionId: number) =>
  prisma.productionDocument.findMany({ where: { productionId, OR: [{ mime: { startsWith: "image/" } }, { mime: "application/pdf" }] }, select: { id: true, name: true, folder: true, mime: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 60 })
    .then(ds => ds.filter(d => MAP_MIME.test(d.mime)));

export async function publicJson(eventId: number, productionId: number, canEdit: boolean) {
  const [e, docs] = await Promise.all([prisma.eventRecord.findUnique({ where: { id: eventId }, select: { publicInfo: true, publicCode: true } }), mapDocs(productionId)]);
  const info = readInfo(safeJson(e?.publicInfo ?? null, {}));
  const mapName = docs.find(d => d.id === info.map.docId)?.name ?? null;
  return { canEdit, info, code: e?.publicCode ?? null, link: e?.publicCode ? `/event-info/${e.publicCode}` : null, rows: cardRows(info, mapName), docs: canEdit ? docs.map(d => ({ id: d.id, name: d.name, folder: d.folder })) : [] };
}

export const saveInfo = (eventId: number, info: PublicInfo) => prisma.eventRecord.update({ where: { id: eventId }, data: { publicInfo: JSON.stringify(info) } });

/** The public page's data: only a switched-on page, only its published parts. */
export async function publicByCode(code: string) {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(code)) return null;
  const e = await prisma.eventRecord.findUnique({
    where: { publicCode: code },
    select: { id: true, productionId: true, status: true, publicInfo: true, liveStart: true, liveEnd: true, production: { select: { name: true, venue: true, logoUrl: true, venueRef: { select: { name: true, city: true } } } } },
  });
  if (!e || e.status === "cancelled") return null;
  const info = readInfo(safeJson(e.publicInfo ?? null, {}));
  if (!info.live) return null;
  const v = publicView(info);
  const place = e.production.venueRef ? [e.production.venueRef.name, e.production.venueRef.city].filter(Boolean).join(", ") : e.production.venue;
  const map = v.mapDocId ? await prisma.productionDocument.findFirst({ where: { id: v.mapDocId, productionId: e.productionId }, select: { id: true, name: true, mime: true } }) : null;
  return { name: e.production.name, place, dates: datesLine(null, e.liveStart, e.liveEnd, null).replace(/^live /, ""), ...v, map: map && MAP_MIME.test(map.mime) ? { name: map.name, image: map.mime.startsWith("image/") } : null, productionId: e.productionId, mapDocId: map?.id ?? null };
}
