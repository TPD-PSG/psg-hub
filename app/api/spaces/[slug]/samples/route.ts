// The workshop's samples library (TWS stage rework step 3): every sample image across its builds,
// with tags, the sample's recipe and method, the build and piece, and whether the designer approved
// it. Search by words or a tag. PSG staff in the space only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInSpace } from "@/lib/spaceAccess";
import { tagsOf } from "@/lib/samples";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInSpace((await params).slug);
  if ("error" in s) return s.error;
  const url = new URL(req.url);
  const tag = (url.searchParams.get("tag") ?? "").trim().toLowerCase();
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const images = await prisma.sampleImage.findMany({
    where: { sample: { job: { entityId: s.space.id } } },
    select: { id: true, round: true, caption: true, tags: true, createdAt: true,
      sample: { select: { id: true, name: true, recipe: true, method: true, approvedImageId: true, status: true, part: { select: { label: true } }, job: { select: { id: true, number: true, title: true } } } } },
    orderBy: { createdAt: "desc" }, take: 2000,
  });
  const rows = images.map(i => ({ ...i, tags: tagsOf(i.tags), url: `/api/sample-images/${i.id}`, approved: i.sample.approvedImageId === i.id }))
    .filter(i => (!tag || i.tags.includes(tag)) && (!q || [i.sample.name, i.caption, i.sample.recipe, i.sample.method, i.sample.job.title, i.sample.part?.label, ...i.tags].some(x => x?.toLowerCase().includes(q))));
  const allTags = new Map<string, number>();
  for (const i of images) for (const t of tagsOf(i.tags)) allTags.set(t, (allTags.get(t) ?? 0) + 1);
  return NextResponse.json({ space: s.space, images: rows.slice(0, 300), total: rows.length, tags: [...allTags].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, n]) => ({ tag: t, count: n })) });
}
