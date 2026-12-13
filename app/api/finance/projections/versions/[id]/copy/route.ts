// Finance › Projections stage 2 (13 Dec 2026): "Save as new version" — copies a version (lines, rules,
// staff plan, notes and settings, including the P&L ones) as the year's next version, so the old one stays as it was.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { loadVersion } from "@/lib/projectionsVersion";
import { copyVersion } from "@/lib/projectionsCopy";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const v = Number.isInteger(id) && id > 0 ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { label?: unknown };
  const copy = await copyVersion(v, who.userId, String(b.label ?? ""));
  return NextResponse.json({ versionId: copy.id, label: copy.label });
}
