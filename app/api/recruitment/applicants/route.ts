// Recruitment stage 3 (10 Dec 2026): applicants across all jobs, filtered by job, stage, source,
// status, consent and date (?job=&stage=&source=&status=&consent=&from=&to=&q=). ?format=csv exports.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { applicantsCsv, listApplicants } from "@/lib/recruitmentBoard";
import { parseApplicantFilters } from "@/lib/recruitmentCore";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const p = new URL(req.url).searchParams;
  const f = parseApplicantFilters(p);
  if (p.get("format") === "csv") {
    return new NextResponse(`﻿${await applicantsCsv(me, f)}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="applicants-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
  }
  return NextResponse.json(await listApplicants(me, f));
}
