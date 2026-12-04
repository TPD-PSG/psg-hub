// Won and lost, and Feedback: every result this person can see, the figures over 12 months, the
// lowest-marked answers and (directors and BD) the library answers by average score.
import { NextResponse } from "next/server";
import { tenderViewer } from "@/lib/tenders";
import { resultsOverview } from "@/lib/tenderResults";

export async function GET() {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  return NextResponse.json(await resultsOverview(v));
}
