// Storage, stage 4 (9 Dec 2026): add photos to an item ({ photos: [{ name, dataUrl }] }), up to 6.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { addItemPhotos, itemError } from "@/lib/storageItemsServer";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  const body = await req.json().catch(() => ({}));
  const item = Number.isInteger(id) ? await prisma.storageItem.findUnique({ where: { id }, select: { id: true } }) : null;
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!Array.isArray(body.photos) || !body.photos.length) return NextResponse.json({ error: "Add a photo" }, { status: 400 });
  try { await addItemPhotos(id, body.photos); } catch (e) { return itemError(e); }
  return NextResponse.json({ photos: await prisma.storageItemPhoto.findMany({ where: { itemId: id }, select: { id: true }, orderBy: { id: "asc" } }) }, { status: 201 });
}
