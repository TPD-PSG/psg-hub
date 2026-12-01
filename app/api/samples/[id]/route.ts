// Change a sample: its name, piece, recipe and method; send the current round to the designer
// (action "send"); or allow extra rounds (action "more", { extra, variation?: { price } }), which
// can add a draft variation to the build for the extra sampling. Delete removes it and its images.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { removeFile } from "@/lib/storage";
import { sendBlock, withMoreRounds } from "@/lib/samples";
import { staffSamples, jobForStaff, jobForSampler, samplesFor, designersOf, tellDesigners } from "@/lib/sampleServer";

const load = (id: string) => (/^\d+$/.test(id) ? prisma.buildSample.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, name: true, status: true, round: true, maxRounds: true, images: { select: { round: true } } } }) : null);
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await load((await params).id);
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await jobForSampler(String(s.jobId));
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const inRound = s.images.filter(i => i.round === s.round).length;

  if (b.action === "send") {
    const designers = (await designersOf(s.jobId)).filter(d => d.email);
    const why = sendBlock(s, inRound, designers.length > 0);
    if (why) return NextResponse.json({ error: why }, { status: 409 });
    await prisma.sampleRound.upsert({ where: { sampleId_round: { sampleId: s.id, round: s.round } }, create: { sampleId: s.id, round: s.round, sentById: o.who.userId }, update: { sentAt: new Date(), sentById: o.who.userId, respondedAt: null, respondedBy: null, outcome: null, chosenImageId: null, feedback: null } });
    await prisma.buildSample.update({ where: { id: s.id }, data: { status: "with_designer" } });
    const emailed = await tellDesigners(s.jobId, `Round ${s.round} of the ${s.name} sample is ready for you to look at.`);
    return NextResponse.json({ ...(await samplesFor(s.jobId, o.staff)), emailed });
  }

  if (b.action === "more") {
    if (!o.staff) return NextResponse.json({ error: "PSG staff allow extra rounds" }, { status: 403 });
    const extra = Number(b.extra ?? 1);
    if (!Number.isInteger(extra) || extra < 1 || extra > 3) return NextResponse.json({ error: "Allow 1 to 3 more rounds" }, { status: 400 });
    if (s.status === "approved") return NextResponse.json({ error: "It's approved" }, { status: 409 });
    let variationId: number | null = null;
    if (b.variation) {
      const price = b.variation.price == null || b.variation.price === "" ? 0 : Number(b.variation.price);
      if (!isFinite(price) || price < 0 || price > 1_000_000) return NextResponse.json({ error: "The variation's price is a number of pounds" }, { status: 400 });
      const last = await prisma.jobVariation.findFirst({ where: { jobId: s.jobId }, orderBy: { number: "desc" }, select: { number: true } });
      const v = await prisma.jobVariation.create({ data: {
        jobId: s.jobId, number: (last?.number ?? 0) + 1, title: `Extra sampling: ${s.name}`.slice(0, 160), createdById: o.who.userId,
        notes: `${extra} extra round${extra === 1 ? "" : "s"} of sampling for ${s.name}, asked for after the rounds on the quote.`,
        lines: { create: [{ description: `Extra sampling round${extra === 1 ? "" : "s"}: ${s.name}`.slice(0, 300), quantity: extra, unit: "round", unitPrice: extra ? Math.round((price / extra) * 100) / 100 : 0 }] },
      }, select: { id: true } });
      variationId = v.id;
    }
    await prisma.buildSample.update({ where: { id: s.id }, data: withMoreRounds(s, extra) });
    return NextResponse.json({ ...(await staffSamples(s.jobId)), variationId });
  }

  const data: Record<string, unknown> = {};
  if ("name" in b) { const n = text(b.name, 120)?.replace(/\s+/g, " "); if (!n) return NextResponse.json({ error: "Name the sample" }, { status: 400 }); data.name = n; }
  if ("recipe" in b) data.recipe = text(b.recipe, 4000);
  if ("method" in b) data.method = text(b.method, 4000);
  if ("partId" in b) {
    const partId = b.partId == null || b.partId === "" ? null : Number(b.partId);
    if (partId !== null && !(await prisma.buildPart.count({ where: { id: partId, jobId: s.jobId } }))) return NextResponse.json({ error: "Pick one of this build's pieces" }, { status: 400 });
    data.partId = partId;
  }
  await prisma.buildSample.update({ where: { id: s.id }, data });
  return NextResponse.json(await samplesFor(s.jobId, o.staff));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await load((await params).id);
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await jobForStaff(String(s.jobId));
  if ("error" in o) return o.error;
  const keys = await prisma.sampleImage.findMany({ where: { sampleId: s.id, fileKey: { not: null } }, select: { fileKey: true } });
  await prisma.buildSample.delete({ where: { id: s.id } });
  for (const k of keys) await removeFile(k.fileKey).catch(() => {});
  return NextResponse.json(await staffSamples(s.jobId));
}
