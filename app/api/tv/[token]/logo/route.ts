// The company logo on a TV screen (14 Dec 2026): the screen's token is the key.
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { validScreenToken } from "@/lib/tvScreen";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!validScreenToken(token)) return new Response("Not found", { status: 404 });
  const s = await prisma.tvScreen.findUnique({ where: { token }, select: { active: true, entityId: true } });
  if (!s?.active || !s.entityId) return new Response("Not found", { status: 404 });
  const e = await prisma.entity.findUnique({ where: { id: s.entityId }, select: { logoKey: true, logoData: true, logoMime: true } });
  if (!e?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(e.logoMime, "logo", { "Cache-Control": "public, max-age=3600" }) });
}
