// Replacing TeamTrack, stage 4a: every freelancer's IR35 status and factors as a CSV for the accountant.
import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { ir35Rows, ratesUser } from "@/lib/crewPayCard";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  const { header, body } = await ir35Rows();
  return new NextResponse(toCsv(header, body), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ir35-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
