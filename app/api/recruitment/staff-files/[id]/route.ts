// Recruitment stage 5 (10 Dec 2026): a document in a new starter's staff file.
import { NextResponse } from "next/server";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { recMe } from "@/lib/recruitment";
import { staffFileFor } from "@/lib/recruitmentOffers";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const f = await staffFileFor(me, Number((await params).id));
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(f.fileKey, f.fileData).catch(() => null);
  if (!buf) return NextResponse.json({ error: "The file can't be found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(f.mime, f.name) });
}
