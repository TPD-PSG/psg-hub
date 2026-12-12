// Finance › Projections (13 Dec 2026, extras): actual figures against the projection. GET: the weeks that are
// over, side by side (projected, actual, difference) by week, month and Sage code, from the Hub's records and
// the Wise feed; and the cash from the real bank balance on. Read-only: nothing in the projection changes.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { actualsFor } from "@/lib/projectionsActuals";
import { gridOf, loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  return NextResponse.json(await actualsFor(v, gridOf(v)));
}
