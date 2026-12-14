// Pictures on a rider (14 Dec 2026). POST { sectionId, caption, width, height, photo: { name, dataUrl } }:
// PSG staff add a JPEG, PNG or WebP picture under a section (the sound mix position, a ground plan).
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { readPhotos } from "@/lib/incidents";
import { saveFile } from "@/lib/storage";
import { PICTURE_LIMITS, RiderInputError, cleanPictureMeta } from "@/lib/riderCore";

const isStaff = (role: string) => role === "admin" || role === "member";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (!isStaff(access.role)) return NextResponse.json({ error: "Only PSG staff can change the rider" }, { status: 403 });
  const rider = await prisma.productionRider.findUnique({ where: { productionId: Number(id) }, select: { id: true } });
  if (!rider) return NextResponse.json({ error: "This show has no rider yet" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  let meta;
  try { meta = cleanPictureMeta(body); } catch (e) {
    if (e instanceof RiderInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const ph = readPhotos(body?.photo ? [body.photo] : [], 1);
  if ("error" in ph) return NextResponse.json({ error: ph.error.replace("Photos need", "Pictures need").replace("A photo", "That picture") }, { status: 400 });
  if (!ph.photos.length) return NextResponse.json({ error: "Choose a picture" }, { status: 400 });
  const [inSection, inRider] = await Promise.all([
    prisma.riderPicture.count({ where: { riderId: rider.id, sectionId: meta.sectionId } }),
    prisma.riderPicture.count({ where: { riderId: rider.id } }),
  ]);
  if (inSection >= PICTURE_LIMITS.perSection) return NextResponse.json({ error: `Up to ${PICTURE_LIMITS.perSection} pictures in a section` }, { status: 400 });
  if (inRider >= PICTURE_LIMITS.perRider) return NextResponse.json({ error: `Up to ${PICTURE_LIMITS.perRider} pictures on a rider` }, { status: 400 });
  const f = ph.photos[0];
  const saved = await saveFile("rider-pictures", f.name, f.buffer, f.mime);
  const pic = await prisma.riderPicture.create({
    data: { riderId: rider.id, ...meta, name: f.name, mime: f.mime, fileKey: saved.key, data: saved.base64 ?? "", sortOrder: inSection },
    select: { id: true, sectionId: true, caption: true, width: true, height: true },
  });
  return NextResponse.json({ picture: { ...pic, url: `/api/productions/${id}/rider/pictures/${pic.id}` } }, { status: 201 });
}
