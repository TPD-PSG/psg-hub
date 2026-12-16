// Apps development stage 8 (15 Dec 2026): one logo of the app's Marketing brand, to show on Rules and brand.
// Needs the Apps tick; only a logo of this app's own brand (never SVG).
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { brandLogo } from "@/lib/devRules";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ key: string; assetId: string }> }) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const { key, assetId } = await ctx.params;
  const app = await getDevApp(key);
  const f = app && Number.isInteger(Number(assetId)) ? await brandLogo(app.id, Number(assetId)) : null;
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(f.data), { headers: { "content-type": f.mime, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
}
