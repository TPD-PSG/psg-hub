// Events stage 2.8: a photo on a client's proposal link (only one in that proposal, and still cleared).
import { NextRequest, NextResponse } from "next/server";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { proposalLinkPhoto } from "@/lib/eventProposalFlow";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string; assetId: string }> }) {
  const { code, assetId } = await params;
  const a = await proposalLinkPhoto(code, Number(assetId) || 0);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(a.fileKey, a.fileData);
  if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(a.fileMime, a.fileName, { "Cache-Control": "private, max-age=3600" }) });
}
