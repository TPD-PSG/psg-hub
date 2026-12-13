// Finance › Projections (13 Dec 2026): the "what if" sliders: ?sales=-10&costs=0&overheads=5&inLate=4&outLate=0
// (nothing is saved).
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { whatIf } from "@/lib/projectionsWhatIf";
import { readKnobs } from "@/lib/projectionsWhatIfCore";
import { loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const k = readKnobs(Object.fromEntries(req.nextUrl.searchParams));
  return NextResponse.json({ knobs: k, ...await whatIf(v, k) });
}
