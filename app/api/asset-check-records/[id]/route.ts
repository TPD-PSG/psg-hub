// Assets stage 2 (15 Dec 2026): a check's certificate.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { assetViewer } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = (await params).id;
  const r = /^\d+$/.test(id) ? await prisma.assetCheckRecord.findUnique({ where: { id: Number(id) } }) : null;
  if (!r?.certName || !r.certMime) return NextResponse.json({ error: "No certificate" }, { status: 404 });
  const buf = await loadFile(r.certKey, r.certData);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(r.certMime, r.certName, { "Cache-Control": "private, max-age=3600" }) });
}
