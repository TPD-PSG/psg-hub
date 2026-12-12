// A cleared marketing picture for Instagram to fetch while posting (Marketing stage 1e). Instagram
// only takes a public link, so this works without signing in but only with a signed link that
// lasts an hour, and only for pictures that are cleared.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { pictureTokenOk } from "@/lib/marketingPostingCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  const id = Number((await params).assetId);
  if (!Number.isInteger(id) || !pictureTokenOk(id, req.nextUrl.searchParams.get("t"))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const a = await prisma.marketingAsset.findUnique({ where: { id }, select: { fileKey: true, fileData: true, fileMime: true, rights: true } });
  // Not SVG (round 5 audit): it can carry scripts, and Instagram doesn't take it anyway
  if (!a || a.rights !== "cleared" || !a.fileMime.startsWith("image/") || /svg/i.test(a.fileMime)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(a.fileKey, a.fileData);
  if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": a.fileMime, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } });
}
