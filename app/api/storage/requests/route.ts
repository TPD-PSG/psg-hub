// Storage, stage 4 (9 Dec 2026): item requests across bookings, open ones first (soonest wanted).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { REQUEST_SELECT } from "@/lib/storageItemsServer";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const [open, recent] = await Promise.all([
    prisma.storageItemRequest.findMany({ where: { status: "open" }, select: REQUEST_SELECT, orderBy: { wantedOn: "asc" } }),
    prisma.storageItemRequest.findMany({ where: { status: { not: "open" } }, select: REQUEST_SELECT, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return NextResponse.json({ open, recent });
}
