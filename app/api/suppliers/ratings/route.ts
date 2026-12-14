// Supplier ratings from shows' close-downs (14 Dec 2026), for the Suppliers page: each supplier's
// average, how many, and the latest few with the show and note. PSG staff only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { averageOf } from "@/lib/crewRatingCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Ratings are for PSG staff" }, { status: 403 });
  const rows = await prisma.supplierRating.findMany({ orderBy: { updatedAt: "desc" }, take: 5000, select: { supplierId: true, score: true, note: true, byName: true, updatedAt: true, production: { select: { id: true, name: true } } } });
  const out: Record<number, { avg: number | null; count: number; latest: { score: number; note: string | null; by: string; show: string; showId: number; at: string }[] }> = {};
  for (const r of rows) {
    const o = (out[r.supplierId] ??= { avg: null, count: 0, latest: [] });
    o.count++;
    if (o.latest.length < 3) o.latest.push({ score: r.score, note: r.note, by: r.byName, show: r.production.name, showId: r.production.id, at: r.updatedAt.toISOString() });
  }
  for (const id of Object.keys(out)) out[Number(id)].avg = averageOf(rows.filter(r => r.supplierId === Number(id)).map(r => r.score));
  return NextResponse.json(out);
}
