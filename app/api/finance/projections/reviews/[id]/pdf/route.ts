// Finance › Projections quarterly reviews (13 Dec 2026): the review pack as a PDF.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { reviewPdf, type ReviewFigures } from "@/lib/projectionsReview";
import { positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const r = id ? await prisma.projectionReview.findUnique({ where: { id }, include: { projection: { select: { yearEnd: true, entityId: true, entity: { select: { name: true } } } } } }) : null;
  if (!r) return NextResponse.json({ error: "That review isn't there any more" }, { status: 404 });
  let f: ReviewFigures | null = null;
  try { f = JSON.parse(r.figures); } catch { /* none */ }
  if (!f?.quarterTotals) return NextResponse.json({ error: "This review has no figures yet: press Work the figures out again" }, { status: 400 });
  const signer = r.signedById ? await prisma.user.findUnique({ where: { id: r.signedById }, select: { name: true } }) : null;
  const ye = r.projection.yearEnd.toISOString().slice(0, 10);
  const doc = await reviewPdf({ ...r, signedBy: signer?.name ?? null }, f, r.projection.entity.name, ye, r.projection.entityId);
  const file = `${r.projection.entity.name} Q${r.quarter} review ${ye}`.replace(/[^\w .()-]+/g, "").slice(0, 120);
  return new NextResponse(Buffer.from(doc.output("arraybuffer")), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${file}.pdf"` } });
}
