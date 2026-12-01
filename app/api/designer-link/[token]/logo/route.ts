// The workshop's logo on a designer's private-link portal (no login).
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { designerByToken } from "@/lib/sampleServer";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const d = await designerByToken((await params).token);
  if (!d) return new Response("Not found", { status: 404 });
  const j = await prisma.job.findUnique({ where: { id: d.jobId }, select: { entity: { select: { logoKey: true, logoData: true, logoMime: true } } } });
  const e = j?.entity;
  if (!e?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(e.logoMime, "logo", { "Cache-Control": "private, max-age=86400" }) });
}
