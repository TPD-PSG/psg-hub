// Scan out to a build (8 Dec 2026, Toby): book several stock items out to one build at once (or return
// them from it), after scanning their QR labels. All or nothing: if one line can't go, none do.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInSpace } from "@/lib/spaceAccess";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInSpace((await params).slug, { materials: true });
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const kind = b.kind === "return" ? "return" : b.kind === "book_out" ? "book_out" : null;
  if (!kind) return NextResponse.json({ error: "Book out or return" }, { status: 400 });
  const jobId = Number(b.jobId);
  const job = Number.isInteger(jobId) ? await prisma.job.findFirst({ where: { id: jobId, entityId: s.space.id }, select: { id: true, number: true, title: true } }) : null;
  if (!job) return NextResponse.json({ error: "Pick the build it's for" }, { status: 400 });
  const lines: { itemId: number; quantity: number }[] = Array.isArray(b.lines) ? b.lines.map((l: { itemId?: unknown; quantity?: unknown }) => ({ itemId: Number(l?.itemId), quantity: Number(l?.quantity) })) : [];
  if (!lines.length) return NextResponse.json({ error: "Scan something first" }, { status: 400 });
  if (lines.length > 200) return NextResponse.json({ error: "200 lines at most at a time" }, { status: 400 });
  const items = await prisma.stockItem.findMany({ where: { id: { in: lines.map(l => l.itemId) }, entityId: s.space.id, archived: false } });
  const byId = new Map(items.map(i => [i.id, i]));
  const want = new Map<number, number>();
  for (const l of lines) {
    const i = byId.get(l.itemId);
    if (!i) return NextResponse.json({ error: "One of those isn't this workshop's stock" }, { status: 400 });
    if (!isFinite(l.quantity) || l.quantity <= 0 || l.quantity > 100_000) return NextResponse.json({ error: `Enter a quantity for ${i.name}` }, { status: 400 });
    want.set(i.id, (want.get(i.id) ?? 0) + l.quantity);
  }
  if (kind === "book_out") for (const [id, q] of want) {
    const i = byId.get(id)!;
    if (q > i.quantity) return NextResponse.json({ error: `Only ${i.quantity} ${i.unit} of ${i.name} in stock` }, { status: 400 });
  }
  const note = kind === "book_out" ? "Scanned out" : "Scanned back in";
  await prisma.$transaction([...want].flatMap(([id, q]) => {
    const i = byId.get(id)!, change = kind === "book_out" ? -q : q;
    return [
      prisma.stockMove.create({ data: { itemId: id, change, kind, jobId: job.id, unitCost: i.unitCost, note, userId: s.user.userId } }),
      prisma.stockItem.update({ where: { id }, data: { quantity: { increment: change } } }),
    ];
  }));
  const value = [...want].reduce((sum, [id, q]) => sum + q * (byId.get(id)!.unitCost ?? 0), 0);
  return NextResponse.json({ ok: true, job, lines: want.size, value: Math.round(value * 100) / 100 });
}
