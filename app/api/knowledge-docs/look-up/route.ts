// Ask across live data (Dec 2026): run one of Ask's read-only look-ups directly, as the signed-in
// person, and see exactly what Ask would see. The same rules as in Ask (and as the pages themselves).
// POST { name: "find_shows" | "budgets" | "schedule" | "who_is_booked", input: {...} }
import { NextRequest, NextResponse } from "next/server";
import { askViewer, runAskTool } from "@/lib/askData";
import { toolsFor } from "@/lib/askDataCore";

export async function POST(req: NextRequest) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (v.role === "client") return NextResponse.json({ error: "Not available" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name : "";
  if (!toolsFor(v).includes(name as never)) return NextResponse.json({ error: `The ${name || "?"} look-up isn't available to you`, available: toolsFor(v) }, { status: 403 });
  const r = await runAskTool(v, name, body.input ?? {});
  return NextResponse.json(r);
}
