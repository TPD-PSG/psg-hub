// A piece's drawing or safety certificate, for anyone with its label's link (no login). Only that
// piece's public kinds (build and assembly drawings, rigging and fire safety certificates).
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { PUBLIC_KINDS, validToken } from "@/lib/piecePublic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  if (!validToken(token) || !/^\d+$/.test(id)) return new Response("Not found", { status: 404 });
  const f = await prisma.pieceFile.findFirst({ where: { id: Number(id), kind: { in: PUBLIC_KINDS }, part: { publicToken: token, job: { status: { not: "cancelled" } } } }, select: { name: true, mime: true, fileKey: true, data: true } });
  if (!f) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(f.fileKey, f.data).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(f.mime, f.name, { "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" }) });
}
