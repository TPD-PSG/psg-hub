// The workshop's logo on a piece's no-login page.
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { validToken } from "@/lib/piecePublic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!validToken(token)) return new Response("Not found", { status: 404 });
  const p = await prisma.buildPart.findUnique({ where: { publicToken: token }, select: { job: { select: { entity: { select: { logoKey: true, logoData: true, logoMime: true } } } } } });
  const e = p?.job.entity;
  if (!e?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(e.logoMime, "logo", { "Cache-Control": "public, max-age=86400" }) });
}
