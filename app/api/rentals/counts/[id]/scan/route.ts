// Scanning in a stock count. POST { barcode, place? }: a place's label says where you are; a unit is
// counted (moved to the place if the Hub had it somewhere else). DELETE ?unit=<id> takes a scan back.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { countScan, undoScan, countView } from "@/lib/rentalStock";

const load = async (id: string) => prisma.rentalCount.findUnique({ where: { id: parseInt(id) || 0 } });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) return notFound();
  const a = await staffForEntity(c.entityId);
  if ("error" in a) return a.error;
  if (c.status !== "counting") return bad(c.status === "review" ? "Counting's finished: reopen the count to scan more" : "This count is closed");
  const b = await req.json().catch(() => ({}));
  const r = await countScan(c, c.entityId, b.barcode, b.place, a.user.userId);
  if (!r.ok) return NextResponse.json({ error: r.message }, { status: r.status });
  return NextResponse.json({ ...r, view: await countView(c.id) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) return notFound();
  const a = await staffForEntity(c.entityId);
  if ("error" in a) return a.error;
  if (c.status !== "counting") return bad("Reopen the count to change it");
  if (!(await undoScan(c.id, parseInt(new URL(req.url).searchParams.get("unit") ?? "") || 0))) return notFound();
  return NextResponse.json({ view: await countView(c.id) });
}
