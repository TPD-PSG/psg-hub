// Stage Door: contractor companies and their public liability insurance (12 Dec 2026), from Supplier.
// Suppliers in the "contractor" category, plus any other supplier with an insurance date. Stage Door matches a
// contractor signing in on the tablet to one of these and warns when the insurance has run out.
// docs/STAGE_DOOR_FEED.md. Bearer STAGE_DOOR_SYNC_TOKEN; read-only; no contact or bank details.
import { NextRequest, NextResponse } from "next/server";
import { makeGuard } from "@/lib/night-run-sync";
import { prisma } from "@/lib/prisma";

const guard = makeGuard("STAGE_DOOR_SYNC_TOKEN");

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const rows = await prisma.supplier.findMany({
    where: { OR: [{ category: "contractor" }, { insuranceExpiry: { not: null } }] },
    select: { id: true, name: true, insuranceProvider: true, insuranceCover: true, insuranceExpiry: true },
    orderBy: { name: "asc" },
  });
  const contractors = rows.map((s) => ({
    ref: `supplier:${s.id}`,
    name: s.name,
    insurer: s.insuranceProvider,
    cover: s.insuranceCover,
    insuranceExpiry: s.insuranceExpiry ? s.insuranceExpiry.toISOString().slice(0, 10) : null,
  }));
  return NextResponse.json({ serverTime: new Date().toISOString(), contractors }, { headers: { "Cache-Control": "no-store" } });
}
