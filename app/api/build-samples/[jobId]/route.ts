// The samples a build has sent to its designer, for its heads of department (staff logins booked
// as a head on the build) and PSG staff. Read-only: making and sending samples stays with PSG staff
// on the Scenic Sampling stage. Outside /api/jobs so staff logins can use it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { sentSamples } from "@/lib/sampleServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  if (!w.staff) {
    const head = w.email ? await prisma.buildStaff.count({ where: { jobId: w.job.id, head: true, profile: { email: w.email, archived: false } } }) : 0;
    if (!head) return NextResponse.json({ error: "Heads of department on the build see its samples" }, { status: 403 });
  }
  return NextResponse.json({ samples: await sentSamples(w.job.id) });
}
