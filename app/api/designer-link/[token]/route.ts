// A build's designer portal by the designer's private link (no login).
import { NextResponse } from "next/server";
import { designerByToken, portalBuild } from "@/lib/sampleServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const d = await designerByToken(token);
  if (!d) return NextResponse.json({ error: "This link doesn't work any more. Ask the workshop for a new one." }, { status: 404 });
  return NextResponse.json({ designer: d.name, ...(await portalBuild(d.jobId, token)) });
}
