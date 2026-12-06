// A marketing report as a PDF (stage 2a): the same file the monthly email carries.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { buildReportPdf } from "@/lib/marketingReportPdf";
import type { ReportData } from "@/lib/marketingReportsCore";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (m.limit !== null) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await prisma.marketingReport.findUnique({ where: { id: Number((await ctx.params).id) || 0 } });
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = JSON.parse(r.data) as ReportData;
  const bytes = Buffer.from(buildReportPdf(d).output("arraybuffer"));
  const name = `PSG marketing ${d.kind === "monthly" ? "report" : "summary"} ${d.start}.pdf`;
  return new NextResponse(bytes, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"` } });
}
