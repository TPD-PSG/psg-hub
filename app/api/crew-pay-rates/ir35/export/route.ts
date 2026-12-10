// Replacing TeamTrack, stage 4a: every freelancer's IR35 status and factors as a CSV for the accountant.
import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { ir35Rows, ratesUser } from "@/lib/crewPayCard";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  const { header, body } = await ir35Rows();
  return new NextResponse(toCsv(header, body), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ir35-${londonToday()}.csv"`, "Cache-Control": "no-store" },
  });
}
