// Assets (15 Dec 2026): the register. GET lists it (search, company, type and status filters);
// POST adds an asset with the next number. Any PSG or TWS staff login.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanBarcode } from "@/lib/rentals";
import { isAssetStatus, isAssetType, matches, onRegister } from "@/lib/assetsCore";
import { isLaptopOrPhone } from "@/lib/assetIssueCore";
import { ASSET_SELECT, assetCompanies, assetViewer, createAsset, forViewer, inputError } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const sp = req.nextUrl.searchParams;
  const raw = sp.get("q") ?? "";
  // A scanner types the label's web address (/k/A-0001): search by the number in it
  const q = /\/k\//.test(raw) ? cleanBarcode(raw) : raw.trim();
  const entityId = Number(sp.get("company")) || null;
  const type = sp.get("type");
  const status = sp.get("status") ?? "current";
  const companies = await assetCompanies();
  const all = await prisma.asset.findMany({
    where: { entityId: entityId ?? { in: companies.map(c => c.id) }, ...(isAssetType(type) ? { type } : {}) },
    select: ASSET_SELECT, orderBy: { number: "asc" },
  });
  const counts = { current: 0, in_use: 0, spare: 0, repair: 0, lost: 0, disposed: 0, all: all.length } as Record<string, number>;
  for (const a of all) { counts[a.status] = (counts[a.status] ?? 0) + 1; if (onRegister(a.status)) counts.current++; }
  // Stage 3: laptops and phones in use with no one named as having them
  const noHolder = (a: (typeof all)[number]) => a.status === "in_use" && isLaptopOrPhone(a) && !a.issues.length;
  counts.noHolder = all.filter(noHolder).length;
  const assets = all
    .filter(a => (status === "all" ? true : status === "current" ? onRegister(a.status) : status === "noHolder" ? noHolder(a) : isAssetStatus(status) ? a.status === status : true))
    .filter(a => matches(a, q))
    .map(a => forViewer(a, v));
  const locations = [...new Set(all.map(a => a.location).filter((x): x is string => !!x))].sort();
  return NextResponse.json({ assets, counts, companies, locations, seeValue: v.seeValue });
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const asset = await createAsset(body, v);
    return NextResponse.json({ asset: forViewer(asset, v) }, { status: 201 });
  } catch (e) { return inputError(e); }
}
