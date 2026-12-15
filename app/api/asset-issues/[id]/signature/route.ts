// Assets stage 3 (15 Dec 2026): the signature on an issue, for staff (the signed record).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assetViewer } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = (await params).id;
  const i = /^\d+$/.test(id) ? await prisma.assetIssue.findUnique({ where: { id: Number(id) }, select: { signature: true } }) : null;
  const m = i?.signature ? /^data:image\/png;base64,(.+)$/.exec(i.signature) : null;
  if (!m) return NextResponse.json({ error: "Not signed" }, { status: 404 });
  return new NextResponse(Buffer.from(m[1], "base64"), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" } });
}
