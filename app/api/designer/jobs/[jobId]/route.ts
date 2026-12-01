// One build in a signed-in designer's portal.
import { NextResponse } from "next/server";
import { designerByLogin, portalBuild } from "@/lib/sampleServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const id = (await params).jobId;
  const d = /^\d+$/.test(id) ? await designerByLogin(Number(id)) : null;
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ designer: d.name, ...(await portalBuild(d.jobId)) });
}
