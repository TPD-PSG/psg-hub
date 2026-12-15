// Storage, stage 4 (9 Dec 2026): a booking's items. GET: the items, moves and requests, and whether
// items can go in yet. POST: check one item in ({ item fields, spaceId, photos }) or many at once
// ({ rows: [item], spaceId, source }), e.g. the checked rows of a load list.
// DELETE (15 Dec 2026): take the ticked items off ({ itemIds }), admins and staff with "Can delete storage items".
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { syncDeposits } from "@/lib/storageBookingServer";
import { checkInBlock, ItemInputError, MAX_IMPORT_ROWS, parseItem } from "@/lib/storageItemsCore";
import { addItemPhotos, checkPhotos, bookingForItems, bookingItems, createItem, deleteItem, idOf, itemError, openCheckIn, readyForItems, spaceFor } from "@/lib/storageItemsServer";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  await syncDeposits();
  const b = id ? await bookingForItems(id) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ booking: b, block: checkInBlock(b), canEdit: v.canEdit, canDelete: v.canDelete, ...(await bookingItems(b.id)) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  const body = await req.json().catch(() => ({}));
  await syncDeposits();
  const b = id ? await bookingForItems(id) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const block = await readyForItems(b);
  if (block) return NextResponse.json({ error: block }, { status: 409 });
  try {
    if (Array.isArray(body.rows)) {
      if (!body.rows.length) throw new ItemInputError("No items to check in");
      if (body.rows.length > MAX_IMPORT_ROWS) throw new ItemInputError(`${MAX_IMPORT_ROWS} items at most at once`);
      const items = body.rows.map((r: Record<string, unknown>, i: number) => {
        try { return parseItem(r); } catch (e) { throw new ItemInputError(`Row ${i + 1}: ${e instanceof Error ? e.message : "couldn't be read"}`); }
      });
      // Every row goes in the one space; a high unit needs every row marked OK for it
      for (const it of items) spaceFor(b, body.spaceId, !!it.highUnitOk);
      const space = spaceFor(b, body.spaceId, true);
      const moveId = await openCheckIn(b.id, v.userId);
      const source = ["excel", "hand"].includes(body.source) ? body.source : "excel";
      const made = [];
      for (const it of items) made.push(await createItem(b, it, space.id, moveId, v.userId, { source }));
      return NextResponse.json({ made, ...(await bookingItems(b.id)) }, { status: 201 });
    }
    const item = parseItem(body);
    // Photos are checked before the item is made, so a bad photo doesn't leave an item half in
    checkPhotos(body.photos);
    const space = spaceFor(b, body.spaceId, !!item.highUnitOk);
    const moveId = await openCheckIn(b.id, v.userId);
    const made = await createItem(b, item, space.id, moveId, v.userId);
    await addItemPhotos(made.id, body.photos);
    return NextResponse.json({ made: [made], ...(await bookingItems(b.id)) }, { status: 201 });
  } catch (e) { return itemError(e); }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  if (!v.canDelete) return NextResponse.json({ error: "You need \"Can delete storage items\" to delete items (Admin › Users)" }, { status: 403 });
  const id = idOf((await params).id);
  const body = await req.json().catch(() => ({}));
  const ids = Array.isArray(body.itemIds) ? body.itemIds.map(Number).filter(Number.isInteger) : [];
  if (!id || !ids.length) return NextResponse.json({ error: "Tick the items to delete" }, { status: 400 });
  // Only this booking's items: an id from another booking is left alone
  const items = await prisma.storageItem.findMany({ where: { id: { in: ids }, bookingId: id }, select: { id: true } });
  if (!items.length) return NextResponse.json({ error: "None of those items are on this booking" }, { status: 404 });
  for (const it of items) await deleteItem(it.id);
  return NextResponse.json({ deleted: items.length, ...(await bookingItems(id)) });
}
