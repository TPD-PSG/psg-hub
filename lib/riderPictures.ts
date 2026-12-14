// Pictures on a rider (14 Dec 2026): listing them for the page and the venue's link, copying them with a
// rider, and clearing out the ones whose section has gone. Stored like other Hub files (saveFile).
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import type { RiderPictureInfo } from "@/lib/riderCore";

const SELECT = { id: true, sectionId: true, caption: true, width: true, height: true } as const;
const ORDER = [{ sortOrder: "asc" as const }, { id: "asc" as const }];

/** The rider's pictures, with the address each is fetched from (the show's own, or the venue link's). */
export async function listPictures(riderId: number, url: (id: number) => string): Promise<RiderPictureInfo[]> {
  const rows = await prisma.riderPicture.findMany({ where: { riderId }, select: SELECT, orderBy: ORDER });
  return rows.map(r => ({ ...r, url: url(r.id) }));
}

/** Copying another show's rider brings its pictures too, as their own files (removing one leaves the other). */
export async function copyPictures(fromRiderId: number, toRiderId: number) {
  const rows = await prisma.riderPicture.findMany({ where: { riderId: fromRiderId }, orderBy: ORDER });
  for (const r of rows) {
    const buf = await loadFile(r.fileKey, r.data);
    if (!buf) continue;
    const saved = await saveFile("rider-pictures", r.name, buf, r.mime);
    await prisma.riderPicture.create({ data: { riderId: toRiderId, sectionId: r.sectionId, caption: r.caption, name: r.name, mime: r.mime, fileKey: saved.key, data: saved.base64 ?? "", width: r.width, height: r.height, sortOrder: r.sortOrder } });
  }
}

/** After a save: pictures under sections the rider no longer has go (the page warns when a section is removed). */
export async function dropOrphans(riderId: number, sectionIds: string[]) {
  const gone = await prisma.riderPicture.findMany({ where: { riderId, sectionId: { notIn: sectionIds } }, select: { id: true, fileKey: true } });
  if (!gone.length) return;
  await prisma.riderPicture.deleteMany({ where: { id: { in: gone.map(g => g.id) } } });
  for (const g of gone) await removeFile(g.fileKey).catch(() => null);
}
