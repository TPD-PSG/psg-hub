// Storage, stage 4 (9 Dec 2026): server side of client items: checking in (by hand, from a load
// list, a TWS build or Rentals kit), photos, moves in and out, and item requests.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile, removeFile } from "@/lib/storage";
import { readPhotos } from "@/lib/incidents";
import { checkInBlock, highUnitBlock, ItemInputError, MAX_ITEM_PHOTOS, nextItemCode, type ItemIn } from "@/lib/storageItemsCore";

export const ITEM_SELECT = {
  id: true, code: true, bookingId: true, spaceId: true, position: true, name: true, kind: true, quantity: true,
  lengthMm: true, widthMm: true, heightMm: true, weightKg: true, clientRef: true, value: true, condition: true,
  conditionNote: true, highUnitOk: true, status: true, source: true, storedPieceId: true, rentalUnitId: true, notes: true,
  checkedInAt: true, space: { select: { id: true, code: true, kind: true, stackedOnId: true } },
  photos: { select: { id: true }, orderBy: { id: "asc" } },
  booking: { select: { id: true, number: true, status: true, client: { select: { id: true, name: true } }, contactName: true, logoAt: true, production: { select: { name: true, logoUrl: true } } } },
} as const;

export const MOVE_SELECT = {
  id: true, direction: true, date: true, staff: true, hours: true, signedBy: true, note: true, finishedAt: true, createdAt: true,
  createdBy: { select: { name: true } }, items: { select: { itemId: true, condition: true } }, request: { select: { id: true } },
} as const;

export const REQUEST_SELECT = {
  id: true, bookingId: true, wantedOn: true, note: true, status: true, declineReason: true, requestedBy: true, createdAt: true, moveId: true,
  items: { select: { item: { select: { id: true, code: true, name: true, status: true } } } },
  booking: { select: { id: true, number: true, client: { select: { name: true } }, contactName: true } },
} as const;

const BOOKING_FOR_ITEMS = {
  id: true, number: true, status: true, startDate: true, endDate: true, depositWeeks: true, depositClearedAt: true, clientId: true,
  contactName: true, contactEmail: true, client: { select: { name: true, billingEmail: true } }, logoAt: true, production: { select: { name: true, logoUrl: true } },
  spaces: { select: { space: { select: { id: true, code: true, kind: true, stackedOnId: true } } }, orderBy: { space: { code: "asc" } } },
} as const;

export const bookingForItems = (id: number) => prisma.storageBooking.findUnique({ where: { id }, select: BOOKING_FOR_ITEMS });
export type ItemsBooking = NonNullable<Awaited<ReturnType<typeof bookingForItems>>>;

export const idOf = (v: string) => (/^\d+$/.test(v) ? Number(v) : null);

export function itemError(e: unknown) {
  if (e instanceof ItemInputError) return NextResponse.json({ error: e.message }, { status: 400 });
  throw e;
}

/** The space an item goes in: one of the booking's, the only one if it has one, and high-unit safe. */
export function spaceFor(b: ItemsBooking, spaceId: unknown, highUnitOk: boolean) {
  const spaces = b.spaces.map(s => s.space);
  let space = spaces.find(s => s.id === Number(spaceId));
  if (spaceId == null || spaceId === "") {
    if (spaces.length !== 1) throw new ItemInputError(`Pick which space it goes in: ${spaces.map(s => s.code).join(" or ")}`);
    space = spaces[0];
  }
  if (!space) throw new ItemInputError(`That space isn't on ${b.number}`);
  const high = highUnitBlock(space, highUnitOk);
  if (high) throw new ItemInputError(high);
  return space;
}

/** Today's check-in for the booking (still open), or a new one. */
export async function openCheckIn(bookingId: number, byId: number | null) {
  const open = await prisma.storageMove.findFirst({ where: { bookingId, direction: "in", finishedAt: null }, orderBy: { id: "desc" }, select: { id: true } });
  if (open) return open.id;
  return (await prisma.storageMove.create({ data: { bookingId, direction: "in", date: new Date(), createdById: byId }, select: { id: true } })).id;
}

/** Checking in is blocked until the deposit clears; the first item in makes a confirmed booking live. */
export async function readyForItems(b: ItemsBooking) {
  const block = checkInBlock(b);
  if (block) return block;
  if (b.status === "confirmed") await prisma.storageBooking.updateMany({ where: { id: b.id, status: "confirmed" }, data: { status: "live", liveAt: new Date() } });
  return null;
}

type Extra = { source?: string; storedPieceId?: number | null; rentalUnitId?: number | null; code?: string };

/** One item in: a new SB- code (or the Rentals barcode), on today's check-in. */
export async function createItem(b: ItemsBooking, item: Partial<ItemIn>, spaceId: number, moveId: number, byId: number | null, extra: Extra = {}) {
  for (let tries = 0; ; tries++) {
    const code = extra.code ?? nextItemCode((await prisma.storageItem.findMany({ where: { code: { startsWith: "SB-" } }, select: { code: true } })).map(i => i.code));
    try {
      const made = await prisma.storageItem.create({
        data: {
          code, bookingId: b.id, spaceId, name: item.name!, kind: item.kind ?? "other", quantity: item.quantity ?? 1, lengthMm: item.lengthMm ?? null,
          widthMm: item.widthMm ?? null, heightMm: item.heightMm ?? null, weightKg: item.weightKg ?? null, clientRef: item.clientRef ?? null,
          value: item.value ?? null, condition: item.condition ?? "good", conditionNote: item.conditionNote ?? null, highUnitOk: item.highUnitOk ?? false,
          position: item.position ?? null, notes: item.notes ?? null, source: extra.source ?? "hand", storedPieceId: extra.storedPieceId ?? null,
          rentalUnitId: extra.rentalUnitId ?? null, checkedInById: byId,
        },
        select: { id: true, code: true },
      });
      await prisma.storageMoveItem.create({ data: { moveId, itemId: made.id } });
      return made;
    } catch (e) {
      // Two people checking in at once took the same number: try the next one
      if ((e as { code?: string })?.code === "P2002" && !extra.code && tries < 5) continue;
      if ((e as { code?: string })?.code === "P2002") throw new ItemInputError(`${code} is already in storage`);
      throw e;
    }
  }
}

/** Check photos from a form ({ name, dataUrl }) before anything is saved. */
export function checkPhotos(raw: unknown, room = MAX_ITEM_PHOTOS) {
  if (Array.isArray(raw) && raw.length > room) throw new ItemInputError(room > 0 ? `${MAX_ITEM_PHOTOS} photos at most on an item${room < MAX_ITEM_PHOTOS ? `: room for ${room} more` : ""}` : `${MAX_ITEM_PHOTOS} photos at most on an item: delete one first`);
  const ph = readPhotos(raw, Math.max(room, 0));
  if ("error" in ph) throw new ItemInputError(ph.error);
  return ph.photos;
}

/** Photos on an item, up to 6. */
export async function addItemPhotos(itemId: number, raw: unknown) {
  if (raw == null || (Array.isArray(raw) && !raw.length)) return;
  const room = MAX_ITEM_PHOTOS - (await prisma.storageItemPhoto.count({ where: { itemId } }));
  const photos = checkPhotos(raw, room);
  const ph = { photos };
  for (const p of ph.photos) {
    const saved = await saveFile("storage-items", p.name, p.buffer, p.mime);
    await prisma.storageItemPhoto.create({ data: { itemId, name: p.name, mime: p.mime, fileKey: saved.key, data: saved.base64 ?? "" } });
  }
}

/** Copy a photo kept elsewhere in the Hub (a TWS piece's packing photo) onto the item. */
export async function copyPhoto(itemId: number, from: { mime: string; buffer: Buffer; name: string }) {
  const saved = await saveFile("storage-items", from.name, from.buffer, from.mime);
  await prisma.storageItemPhoto.create({ data: { itemId, name: from.name, mime: from.mime, fileKey: saved.key, data: saved.base64 ?? "" } });
}

export async function deleteItem(id: number) {
  const photos = await prisma.storageItemPhoto.findMany({ where: { itemId: id }, select: { fileKey: true } });
  await prisma.storageItem.delete({ where: { id } });
  for (const p of photos) await removeFile(p.fileKey).catch(() => {});
}

/** Everything about a booking's items: the items, the moves, the requests. */
export async function bookingItems(bookingId: number) {
  const [items, moves, requests] = await Promise.all([
    prisma.storageItem.findMany({ where: { bookingId }, select: ITEM_SELECT, orderBy: [{ status: "asc" }, { code: "asc" }] }),
    prisma.storageMove.findMany({ where: { bookingId }, select: MOVE_SELECT, orderBy: [{ date: "desc" }, { id: "desc" }] }),
    prisma.storageItemRequest.findMany({ where: { bookingId }, select: REQUEST_SELECT, orderBy: [{ status: "asc" }, { wantedOn: "asc" }] }),
  ]);
  return { items, moves, requests };
}

/** What a client sees of their items: no values set by staff are hidden, but nothing internal either. */
export async function clientItems(clientId: number) {
  const bookings = await prisma.storageBooking.findMany({ where: { clientId, items: { some: {} } }, select: { id: true, number: true, status: true }, orderBy: { startDate: "desc" } });
  return Promise.all(bookings.map(async b => ({
    ...b,
    items: await prisma.storageItem.findMany({
      where: { bookingId: b.id }, orderBy: [{ status: "asc" }, { code: "asc" }],
      select: { id: true, code: true, name: true, kind: true, quantity: true, condition: true, conditionNote: true, status: true, position: true, clientRef: true, space: { select: { code: true } }, photos: { select: { id: true }, orderBy: { id: "asc" } } },
    }),
    requests: await prisma.storageItemRequest.findMany({ where: { bookingId: b.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, wantedOn: true, status: true, declineReason: true, note: true, items: { select: { item: { select: { code: true, name: true } } } } } }),
  })));
}
