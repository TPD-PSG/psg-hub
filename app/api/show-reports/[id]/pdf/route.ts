import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { requireRecordAccess } from "@/lib/access";
import { loadFile } from "@/lib/storage";
import { disposition } from "@/lib/fileHeaders";
import { isDocx, DOCX_MIME } from "@/lib/reportFiles";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const rec = await requireRecordAccess("showReport", id);

  if ("error" in rec) return rec.error;
  const report = await prisma.showReport.findUnique({
    where: { id: parseInt(id) },
    select: { rawPdf: true, pdfKey: true, emailSubject: true, reportDate: true, performanceNumber: true },
  });

  const buffer = report ? await loadFile(report.pdfKey, report.rawPdf) : null;
  if (!report || !buffer) return NextResponse.json({ error: "No PDF available" }, { status: 404 });
  // Most reports are PDFs; some arrive as Word documents and download as those
  const docx = isDocx(Buffer.from(buffer));
  const ext = docx ? ".docx" : ".pdf";
  const filename = report.emailSubject
    ? report.emailSubject.replace(/\.(pdf|docx)$/i, "") + ext
    : `show-report-${report.performanceNumber ?? id}${ext}`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": docx ? DOCX_MIME : "application/pdf",
      "Content-Disposition": disposition(filename), // accented show names download too (round 4 audit)
      "Content-Length": String(buffer.length),
    },
  });
}
