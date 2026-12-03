// Add damage photos: { hireUnitId } (a unit checked in damaged) or { repairId }, with { photos: [{ name, dataUrl }], caption? }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, bad, text } from "@/lib/rentalAccess";
import { readPhotos } from "@/lib/incidents";
import { saveFile } from "@/lib/storage";
import { photoTarget, PHOTO_SELECT, MAX_RENTAL_PHOTOS } from "@/lib/rentalPhotos";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const t = await photoTarget(b);
  if (!t) return bad("Which unit's damage is this?", 404);
  const a = await staffForEntity(t.entityId);
  if ("error" in a) return a.error;
  const room = MAX_RENTAL_PHOTOS - (await prisma.rentalPhoto.count({ where: t.count }));
  if (room <= 0) return bad(`${MAX_RENTAL_PHOTOS} photos at most here; delete one first`);
  const ph = readPhotos(b.photos, Math.min(room, 6));
  if ("error" in ph) return bad(ph.error.replace("on a report", "at once"));
  if (!ph.photos.length) return bad("Add a photo");
  const caption = text(b.caption, 200);
  for (const p of ph.photos) {
    const saved = await saveFile("rental-damage", p.name, p.buffer, p.mime);
    await prisma.rentalPhoto.create({ data: { entityId: t.entityId, unitId: t.unitId, hireId: t.hireId, hireUnitId: t.hireUnitId, repairId: t.repairId, caption, name: p.name, mime: p.mime, fileKey: saved.key, data: saved.base64 ?? "", takenById: a.user.userId } });
  }
  return NextResponse.json({ photos: await prisma.rentalPhoto.findMany({ where: t.count, orderBy: { id: "asc" }, select: PHOTO_SELECT }) }, { status: 201 });
}
