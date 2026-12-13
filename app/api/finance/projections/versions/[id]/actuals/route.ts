// Finance › Projections (13 Dec 2026, extras): actual figures against the projection. GET: the weeks that are
// over, side by side (projected, actual, difference) by week, month and Sage code, from the Hub's records and
// the Wise feed; and the cash from the real bank balance on. Read-only: nothing in the projection changes.
// 13 Dec 2026: also "sage": the uploaded Sage figures against the P&L (null when none are uploaded).
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { actualsFor } from "@/lib/projectionsActuals";
import { sageFor } from "@/lib/projectionsSage";
import { gridOf, loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const grid = gridOf(v);
  return NextResponse.json({ ...await actualsFor(v, grid), sage: await sageFor(v, grid), alertDrift: v.projection.alertDrift, warnBelow: v.warnBelow });
}
