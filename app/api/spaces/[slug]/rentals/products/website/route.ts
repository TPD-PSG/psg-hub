// Show or hide several kit items on the website at once (Kit, 11 Dec 2026): { ids: [..], on: true|false }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { ensureWebSlugs, pingRentalsSites } from "@/lib/rentalsWeb";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[] : [];
  if (!ids.length) return bad("Tick some kit first");
  if (typeof b.on !== "boolean") return bad("Show or hide?");
  const r = await prisma.rentalProduct.updateMany({ where: { id: { in: ids }, entityId: s.space.id, archived: false }, data: { onWebsite: b.on } });
  if (b.on) await ensureWebSlugs(s.space.id, ids);
  pingRentalsSites();
  return NextResponse.json({ changed: r.count });
}
