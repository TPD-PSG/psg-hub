// Storage, stage 4 (9 Dec 2026): one item, by its id or its code (what the QR label scans to).
// GET: the item and its history. PATCH: change its details or move it (any storage staff).
// DELETE: an item checked in by mistake (admins only).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { highUnitBlock, ItemInputError, parseItem } from "@/lib/storageItemsCore";
import { deleteItem, ITEM_SELECT, itemError } from "@/lib/storageItemsServer";

export const dynamic = "force-dynamic";

/** By code first (a Rentals barcode may be all digits), then an SB- code typed in lower case, then by id. */
async function findItem(raw: string) {
  const ref = decodeURIComponent(raw).trim();
  return (await prisma.storageItem.findUnique({ where: { code: ref }, select: ITEM_SELECT }))
    ?? (ref.toUpperCase() !== ref ? await prisma.storageItem.findUnique({ where: { code: ref.toUpperCase() }, select: ITEM_SELECT }) : null)
    ?? (/^\d+$/.test(ref) ? await prisma.storageItem.findUnique({ where: { id: Number(ref) }, select: ITEM_SELECT }) : null);
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const item = await findItem((await params).id);
  if (!item) return NextResponse.json({ error: "No item with that code" }, { status: 404 });
  const [moves, spaces] = await Promise.all([
    prisma.storageMoveItem.findMany({ where: { itemId: item.id }, select: { condition: true, move: { select: { id: true, direction: true, date: true, staff: true, hours: true, signedBy: true, createdBy: { select: { name: true } } } } }, orderBy: { move: { date: "desc" } } }),
    prisma.storageBookingSpace.findMany({ where: { bookingId: item.bookingId }, select: { space: { select: { id: true, code: true, kind: true, stackedOnId: true } } } }),
  ]);
  return NextResponse.json({ item, moves, spaces: spaces.map(s => s.space), canEdit: v.canEdit });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  const body = await req.json().catch(() => ({}));
  const item = Number.isInteger(id) ? await prisma.storageItem.findUnique({ where: { id }, select: { id: true, bookingId: true, highUnitOk: true, spaceId: true } }) : null;
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const data: Record<string, unknown> = parseItem(body, true);
    // Marked or damaged needs a note: the one sent, or the one it has (a blank note sent counts as none)
    if (data.condition === "marked" || data.condition === "damaged" || "conditionNote" in data) {
      const cur = await prisma.storageItem.findUnique({ where: { id }, select: { condition: true, conditionNote: true } });
      const condition = (data.condition as string | undefined) ?? cur?.condition;
      const note = "conditionNote" in data ? data.conditionNote : cur?.conditionNote;
      if ((condition === "marked" || condition === "damaged") && !note) throw new ItemInputError("Say what the marks or damage are");
    }
    const highUnitOk = "highUnitOk" in data ? !!data.highUnitOk : item.highUnitOk;
    const spaceId = "spaceId" in body ? Number(body.spaceId) : item.spaceId;
    if ("spaceId" in body || "highUnitOk" in data) {
      const link = await prisma.storageBookingSpace.findFirst({ where: { bookingId: item.bookingId, spaceId: spaceId ?? 0 }, select: { space: { select: { code: true, stackedOnId: true } } } });
      if (!link) throw new ItemInputError("That space isn't on this item's booking");
      const high = highUnitBlock(link.space, highUnitOk);
      if (high) throw new ItemInputError(high);
      data.spaceId = spaceId;
    }
    await prisma.storageItem.update({ where: { id }, data });
    return NextResponse.json({ item: await prisma.storageItem.findUnique({ where: { id }, select: ITEM_SELECT }) });
  } catch (e) { return itemError(e); }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  if (!v.canEdit) return NextResponse.json({ error: "Only an admin can delete an item" }, { status: 403 });
  const id = Number((await params).id);
  const item = Number.isInteger(id) ? await prisma.storageItem.findUnique({ where: { id }, select: { id: true, _count: { select: { moves: { where: { move: { direction: { not: "in" } } } } } } } }) : null;
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (item._count.moves) return NextResponse.json({ error: "This item has been out and back, so its history is kept. Change its details instead." }, { status: 409 });
  await deleteItem(id);
  return NextResponse.json({ deleted: true });
}
