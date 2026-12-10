// Storage, stage 4 (9 Dec 2026): every client item, to find one (?q= code, name, client ref or client; ?out=1 for items out).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { ITEM_SELECT } from "@/lib/storageItemsServer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  const status = req.nextUrl.searchParams.get("out") === "1" ? "out" : "in";
  const items = await prisma.storageItem.findMany({
    where: {
      status,
      ...(q ? { OR: [{ code: { contains: q } }, { name: { contains: q } }, { clientRef: { contains: q } }, { booking: { client: { name: { contains: q } } } }, { booking: { number: { contains: q } } }] } : {}),
    },
    select: ITEM_SELECT, orderBy: { code: "asc" }, take: 300,
  });
  const counts = { in: await prisma.storageItem.count({ where: { status: "in" } }), out: await prisma.storageItem.count({ where: { status: "out" } }) };
  return NextResponse.json({ items, counts });
}
