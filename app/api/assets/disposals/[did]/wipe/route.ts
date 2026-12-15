// Assets stage 7 (15 Dec 2026): a disposal's data-wipe certificate.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { assetViewer } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ did: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = (await params).did;
  const d = /^\d+$/.test(id) ? await prisma.assetDisposal.findUnique({ where: { id: Number(id) }, select: { wipeName: true, wipeMime: true, wipeKey: true, wipeData: true } }) : null;
  if (!d?.wipeName || !d.wipeMime) return NextResponse.json({ error: "No certificate" }, { status: 404 });
  const buf = await loadFile(d.wipeKey, d.wipeData);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(d.wipeMime, d.wipeName, { "Cache-Control": "private, max-age=3600" }) });
}
