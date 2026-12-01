// A build's pieces in Final Approval (outside /api/jobs so staff logins on the build can use it).
import { NextResponse } from "next/server";
import { workerFor } from "@/lib/pieceServer";
import { approvalsView } from "@/lib/approvalServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  return NextResponse.json(await approvalsView(w));
}
