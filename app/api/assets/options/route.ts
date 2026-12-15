// Assets (15 Dec 2026): what the add and edit forms pick from: the companies, suppliers and places used.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assetCompanies, assetViewer } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const [companies, suppliers, places] = await Promise.all([
    assetCompanies(),
    prisma.supplier.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" }, take: 3000 }),
    prisma.asset.findMany({ where: { location: { not: null } }, select: { location: true }, distinct: ["location"] }),
  ]);
  return NextResponse.json({ companies, suppliers, locations: places.map(p => p.location).filter(Boolean).sort(), seeValue: v.seeValue });
}
