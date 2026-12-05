// Move a show report to another show (5 Dec 2026: two Sleeping Beautys ran at once and a report went
// to the wrong one). Reports from the same email (a matinee and an evening) move together. Later
// reports from that sender follow, since the import looks at where a sender's reports went.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess, requireProductionAccess } from "@/lib/access";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("showReport", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const to = Number(body.productionId);
  if (!Number.isInteger(to) || to <= 0) return NextResponse.json({ error: "Choose a show to move it to" }, { status: 400 });
  const target = await requireProductionAccess(to, "reports");
  if ("error" in target) return target.error;

  const report = await prisma.showReport.findUnique({ where: { id: Number(id) }, select: { id: true, productionId: true, emailSubject: true, emailFrom: true } });
  if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
  if (report.productionId === to) return NextResponse.json({ error: "It's already on that show" }, { status: 400 });

  // The same email's other reports (only emailed ones: an upload's "subject" is its file name)
  const where = report.emailSubject && report.emailFrom
    ? { productionId: report.productionId, emailSubject: report.emailSubject, emailFrom: report.emailFrom }
    : { id: report.id };
  // { preview: true }: how many would move, so the page can ask first (round 4 audit)
  if (body.preview === true) return NextResponse.json({ count: await prisma.showReport.count({ where }) });
  const moved = await prisma.showReport.updateMany({ where, data: { productionId: to, productionMatched: true } });
  return NextResponse.json({ moved: moved.count, productionId: to });
}
