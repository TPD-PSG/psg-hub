// The build's project logo, for the top of the build page: its own (uploaded), else its production's.
// Upload and remove go through ./artwork (the same file the labels have always used).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { PROJECT_LOGO_SELECT, projectLogoUrl } from "@/lib/projectLogo";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  const job = await prisma.job.findUnique({ where: { id: w.job.id }, select: PROJECT_LOGO_SELECT });
  return NextResponse.json({ url: projectLogoUrl(job), own: !!job?.files[0], canChange: w.staff });
}
