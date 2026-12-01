// A piece's packaging (once it's complete at every earlier stage). PUT saves the details from the
// dialog: packaging lines ({ lines: [{ material, quantity, unit }] }), storage location, weight and
// note, loading position, trailer, item number, loading date and time.
// POST { action }: "complete" (needs the label printed and a photo), "reopen", "loaded"/"unloaded"
// (the to-be-loaded checklist), "printed" (its label).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { packagesView, savePackage, partOfBuild, notReadyFor } from "@/lib/packageServer";
import { packageFields, packageCompleteBlock, packagingLines } from "@/lib/packaging";
import { locationIn } from "@/lib/setStorage";

async function who(partId: string) {
  const p = /^\d+$/.test(partId) ? await prisma.buildPart.findUnique({ where: { id: Number(partId) }, select: { jobId: true } }) : null;
  if (!p) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const w = await workerFor(p.jobId);
  if ("error" in w) return w;
  const part = await partOfBuild(w, Number(partId));
  return part ? { w, part } : { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
}

export async function PUT(req: Request, { params }: { params: Promise<{ partId: string }> }) {
  const o = await who((await params).partId);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const f = packageFields(b);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  let locationId: number | null | undefined;
  if ("locationId" in b) {
    const l = await locationIn(o.w.job.entityId, b.locationId);
    if ("error" in l) return NextResponse.json({ error: l.error }, { status: 400 });
    locationId = l.id;
  }
  let lines;
  if ("lines" in b) {
    const l = packagingLines(b.lines);
    if ("error" in l) return NextResponse.json({ error: l.error }, { status: 400 });
    lines = l.lines;
  }
  const r = await savePackage(o.w, o.part.id, f.data, locationId, lines);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await packagesView(o.w));
}

export async function POST(req: Request, { params }: { params: Promise<{ partId: string }> }) {
  const o = await who((await params).partId);
  if ("error" in o) return o.error;
  const { action } = await req.json().catch(() => ({}));
  const pkg = o.part.pkg;
  if (!pkg) return NextResponse.json({ error: "Add its packaging details first" }, { status: 409 });
  const now = new Date();
  if (action === "complete") {
    const left = notReadyFor(o.part);
    const why = left.length ? `Finish its earlier stages first (${left.join(", ")})` : packageCompleteBlock({ ...pkg, lines: pkg._count.lines });
    if (why) return NextResponse.json({ error: why }, { status: 409 });
    await prisma.piecePackage.update({ where: { id: pkg.id }, data: { completedAt: now, completedById: o.w.userId } });
  } else if (action === "reopen") {
    if (!pkg.completedAt) return NextResponse.json({ error: "It isn't complete" }, { status: 409 });
    await prisma.piecePackage.update({ where: { id: pkg.id }, data: { completedAt: null, completedById: null, loadedAt: null } });
  } else if (action === "printed") {
    await prisma.piecePackage.update({ where: { id: pkg.id }, data: { labelPrintedAt: now } });
  } else if (action === "loaded" && !pkg.completedAt) {
    return NextResponse.json({ error: "Mark it packaged before it's loaded" }, { status: 409 });
  } else if (action === "loaded" || action === "unloaded") {
    await prisma.piecePackage.update({ where: { id: pkg.id }, data: { loadedAt: action === "loaded" ? now : null } });
  } else return NextResponse.json({ error: "Complete, reopen, printed, loaded or unloaded" }, { status: 400 });
  return NextResponse.json(await packagesView(o.w));
}
