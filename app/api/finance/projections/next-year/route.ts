// Finance › Projections (15 Dec 2026): Start next year. POST { projectionId } makes the company's next year
// from that year's main version (lib/projectionsNextYear.ts). For people who can change projections.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { startNextYear } from "@/lib/projectionsNextYear";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { projectionId?: unknown };
  const id = Number(b.projectionId);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Choose the year to start from" }, { status: 400 });
  const r = await startNextYear(id, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r, { status: 201 });
}
