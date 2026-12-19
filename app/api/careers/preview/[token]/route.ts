// A job's private preview (19 Dec 2026): the careers websites show any job, draft included, on its
// real page from a signed link, marked as a preview. Nothing here takes applications.
import { NextResponse } from "next/server";
import { previewJob } from "@/lib/recruitmentCareers";
import { previewJobId } from "@/lib/recruitmentPreview";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const h = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  const id = previewJobId((await params).token);
  const job = id ? await previewJob(id) : null;
  return job ? NextResponse.json(job, { headers: h }) : NextResponse.json({ error: "This preview link isn't valid any more" }, { status: 404, headers: h });
}
