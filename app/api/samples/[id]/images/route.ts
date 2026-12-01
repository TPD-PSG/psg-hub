// Add images to a sample's current round (up to 3 a round), each with a caption and tags.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { uploadBlock, cleanTags, IMAGES_PER_ROUND } from "@/lib/samples";
import { samplesFor, jobForSampler } from "@/lib/sampleServer";

const TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const s = /^\d+$/.test(id) ? await prisma.buildSample.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, status: true, round: true, maxRounds: true, images: { select: { round: true } } } }) : null;
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await jobForSampler(String(s.jobId));
  if ("error" in o) return o.error;
  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("images") ?? []).filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return NextResponse.json({ error: "Choose an image" }, { status: 400 });
  const have = s.images.filter(i => i.round === s.round).length;
  const why = uploadBlock(s, have);
  if (why) return NextResponse.json({ error: why }, { status: 409 });
  if (have + files.length > IMAGES_PER_ROUND) return NextResponse.json({ error: `A round has up to ${IMAGES_PER_ROUND} images: ${IMAGES_PER_ROUND - have} more can go in this one` }, { status: 400 });
  for (const f of files) {
    if (!TYPES.includes(f.type)) return NextResponse.json({ error: "Images must be JPEG, PNG or WebP" }, { status: 400 });
    if (f.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Each image must be under 10 MB" }, { status: 400 });
  }
  const caption = String(form?.get("caption") ?? "").trim().slice(0, 200) || null;
  const tags = cleanTags(String(form?.get("tags") ?? ""));
  for (const f of files) {
    const stored = await saveFile("sample-images", f.name || "sample.jpg", await f.arrayBuffer(), f.type);
    await prisma.sampleImage.create({ data: { sampleId: s.id, round: s.round, fileKey: stored.key, data: stored.base64, mime: f.type, caption, tags: tags.length ? JSON.stringify(tags) : null, uploadedById: o.who.userId } });
  }
  return NextResponse.json(await samplesFor(s.jobId, o.staff), { status: 201 });
}
