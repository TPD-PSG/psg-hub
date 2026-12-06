// Marketing reports (stage 2a, 6 Dec 2026): GET lists the weekly summaries and monthly reports with
// who gets them; POST (admins) makes the latest one now, and sends it if asked. Reports cover every
// brand, so people limited to some companies don't see them.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { makeReport, reportRecipients, sendReport } from "@/lib/marketingReports";
import { lastPeriod, periodLabel, type ReportData, type ReportKind } from "@/lib/marketingReportsCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (m.limit !== null) return NextResponse.json({ error: "Reports cover every brand, so they're for people who see all of them" }, { status: 403 });
  const rows = await prisma.marketingReport.findMany({ orderBy: [{ periodStart: "desc" }, { kind: "asc" }], take: 60 });
  return NextResponse.json({
    admin: m.admin,
    recipients: await reportRecipients(),
    reports: rows.map(r => {
      const d = JSON.parse(r.data) as ReportData;
      return { id: r.id, kind: r.kind, periodStart: r.periodStart, periodEnd: r.periodEnd, label: periodLabel(r.kind as ReportKind, r.periodStart, r.periodEnd), createdAt: r.createdAt, sentAt: r.sentAt, sentTo: r.sentTo, totals: d.totals };
    }),
  });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  const body = await req.json().catch(() => ({})) as { kind?: string; send?: boolean; again?: boolean };
  if (body.kind !== "weekly" && body.kind !== "monthly") return NextResponse.json({ error: "Weekly or monthly?" }, { status: 400 });
  const { start, end } = lastPeriod(body.kind);
  const r = await makeReport(body.kind, start, end);
  const sent = body.send ? await sendReport(r.id, { again: !!body.again }) : null;
  return NextResponse.json({ id: r.id, sent });
}
