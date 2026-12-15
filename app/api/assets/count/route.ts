// Assets stage 9 (15 Dec 2026): stock checks. GET the list (and whether you can start one); POST
// { entityId?, name? } starts one (admins and keepers).
import { NextRequest, NextResponse } from "next/server";
import { assetCompanies, assetViewer } from "@/lib/assetsServer";
import { canRunCount, countsList, startCount } from "@/lib/assetCount";
import { countError } from "@/lib/assetCountRoute";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const [list, canRun, companies] = await Promise.all([countsList(), canRunCount(v), assetCompanies()]);
  return NextResponse.json({ list, canRun, companies: companies.map(c => ({ id: c.id, name: c.name })) });
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  try { const c = await startCount((await req.json().catch(() => ({}))) as Record<string, unknown>, v); return NextResponse.json({ count: c }, { status: 201 }); }
  catch (e) { return countError(e); }
}
