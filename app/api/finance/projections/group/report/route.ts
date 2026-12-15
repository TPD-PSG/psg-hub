// Finance › Projections (15 Dec 2026): the whole group's year as a PDF (lib/projectionsGroupReport.ts).
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { groupReportPdf } from "@/lib/projectionsGroupReport";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const ye = req.nextUrl.searchParams.get("yearEnd") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ye)) return NextResponse.json({ error: "Choose a year" }, { status: 400 });
  const r = await groupReportPdf(ye);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return new NextResponse(Buffer.from(r.doc.output("arraybuffer")), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${r.file}.pdf"` } });
}
