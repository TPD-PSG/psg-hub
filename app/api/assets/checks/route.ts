// Assets stage 2 (15 Dec 2026): the checks due list, every company (any staff).
import { NextRequest, NextResponse } from "next/server";
import { assetCompanies, assetViewer } from "@/lib/assetsServer";
import { dueList } from "@/lib/assetChecks";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const companies = await assetCompanies();
  const company = Number(req.nextUrl.searchParams.get("company")) || null;
  const lines = await dueList({ entityIds: company ? [company] : companies.map(c => c.id) });
  return NextResponse.json({ lines, companies });
}
