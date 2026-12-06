// The file of a marketing asset (pictures and videos open; anything else downloads).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { assetWhere, marketingUser } from "@/lib/marketing";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number((await params).assetId);
  const a = Number.isInteger(id) ? await prisma.marketingAsset.findFirst({ where: { id, ...assetWhere(m) }, select: { fileKey: true, fileData: true, fileMime: true, fileName: true } }) : null;
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(a.fileKey, a.fileData);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(a.fileMime, a.fileName, { "Cache-Control": "private, max-age=3600" }) });
}
