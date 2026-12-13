// Finance › Projections (13 Dec 2026, extras): download a version as a PDF — summary, cash by month, the
// P&L, the balance sheet and the weekly cash grid, then Actual so far, Purchase tests and Compare (?compare=<id>,
// else the version before). Pay in the staff plan is never put in the file.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { projectionPdf } from "@/lib/projectionsPdfFor";
import { loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const doc = await projectionPdf(v, { compare: positiveId(req.nextUrl.searchParams.get("compare")) });
  const ye = v.projection.yearEnd.toISOString().slice(0, 10);
  const bytes = Buffer.from(doc.output("arraybuffer"));
  const file = `${v.projection.entity.name} projections ${ye} ${v.label}`.replace(/[^\w .()-]+/g, "").slice(0, 120);
  return new NextResponse(bytes, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${file}.pdf"` } });
}
