// A piece's drawing or reference: opened by anyone working on the build; removed by PSG staff or
// whoever added it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, removeFile } from "@/lib/storage";
import { workerForPart, piecesView } from "@/lib/pieceServer";

const load = (id: string) => (/^\d+$/.test(id) ? prisma.pieceFile.findUnique({ where: { id: Number(id) } }) : null);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await load((await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  const o = await workerForPart(f.partId);
  if ("error" in o) return new Response("Forbidden", { status: o.error.status });
  const bytes = await loadFile(f.fileKey, f.data).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(f.mime, f.name, { "Cache-Control": "private, max-age=86400" }) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await load((await params).id);
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await workerForPart(f.partId);
  if ("error" in o) return o.error;
  if (!o.w.staff && f.uploadedById !== o.w.userId) return NextResponse.json({ error: "Only PSG staff or whoever added it can remove it" }, { status: 403 });
  await prisma.pieceFile.delete({ where: { id: f.id } });
  await removeFile(f.fileKey).catch(() => {});
  return NextResponse.json(await piecesView(o.w, new URL(req.url).searchParams.get("stage") === "scenic" ? "scenic" : "build"));
}
