// A photo of a piece packed (kept with the build's photos); needed before it's marked complete.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storePhotos } from "@/lib/spaceBoard";
import { workerFor } from "@/lib/pieceServer";
import { packagesView, partOfBuild } from "@/lib/packageServer";

export async function POST(req: Request, { params }: { params: Promise<{ partId: string }> }) {
  const id = (await params).partId;
  const p = /^\d+$/.test(id) ? await prisma.buildPart.findUnique({ where: { id: Number(id) }, select: { jobId: true } }) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const w = await workerFor(p.jobId);
  if ("error" in w) return w.error;
  const part = await partOfBuild(w, Number(id));
  if (!part?.pkg) return NextResponse.json({ error: "Add its packaging details first" }, { status: 409 });
  if (part.pkg.completedAt) return NextResponse.json({ error: "It's marked complete: reopen it to change it" }, { status: 409 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Add a photo" }, { status: 400 });
  let rows;
  try { rows = await storePhotos([file], w.job.entityId, w.userId, { jobId: w.job.id, caption: `Packed: ${part.label}`.slice(0, 200) }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
  const photo = await prisma.spacePhoto.create({ data: rows[0], select: { id: true } });
  await prisma.piecePackage.update({ where: { id: part.pkg.id }, data: { photoId: photo.id } });
  return NextResponse.json(await packagesView(w), { status: 201 });
}
