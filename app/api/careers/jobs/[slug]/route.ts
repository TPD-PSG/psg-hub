// Recruitment stage 2 (10 Dec 2026): one job for its careers page, while it's taking applications.
import { NextResponse } from "next/server";
import { careersJob } from "@/lib/recruitmentCareers";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const job = await careersJob((await params).slug);
  const h = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" };
  return job ? NextResponse.json(job, { headers: h }) : NextResponse.json({ error: "This job is no longer taking applications" }, { status: 404, headers: h });
}
