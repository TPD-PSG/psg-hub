// A rider picture on a venue's no-login link (14 Dec 2026): only that show's pictures, only while the link works.
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { TOKEN_RE } from "@/lib/riderServer";

const gone = () => new Response("Not found", { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; picId: string }> }) {
  const { token, picId } = await params;
  const n = Number(picId);
  if (!TOKEN_RE.test(token) || !Number.isInteger(n) || n <= 0) return gone();
  const rv = await prisma.riderVenue.findUnique({ where: { token }, select: { riderId: true, rider: { select: { production: { select: { archived: true } } } } } });
  if (!rv || rv.rider.production.archived) return gone();
  const f = await prisma.riderPicture.findUnique({ where: { id: n }, select: { riderId: true, name: true, mime: true, fileKey: true, data: true } });
  if (!f || f.riderId !== rv.riderId) return gone();
  const buf = await loadFile(f.fileKey, f.data);
  if (!buf) return gone();
  return new Response(new Uint8Array(buf), { headers: fileHeaders(f.mime, f.name, { "Cache-Control": "private, max-age=300" }) });
}
