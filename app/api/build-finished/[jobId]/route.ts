// A build's pieces on the Finished stage (outside /api/jobs so staff logins on the build can see
// it): each piece green when it's complete at every stage, red with what's left otherwise.
import { NextResponse } from "next/server";
import { workerFor } from "@/lib/pieceServer";
import { finishedView } from "@/lib/deliveryServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  return NextResponse.json(await finishedView(w));
}
