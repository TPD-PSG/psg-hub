// Events stage 2.7: a cleared photo from the marketing library, for a proposal (the events team; not crew).
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { proposalPhoto } from "@/lib/eventProposals";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const a = await proposalPhoto(Number((await params).assetId) || 0);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(a.fileKey, a.fileData);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(a.fileMime, a.fileName, { "Cache-Control": "private, max-age=3600" }) });
}
