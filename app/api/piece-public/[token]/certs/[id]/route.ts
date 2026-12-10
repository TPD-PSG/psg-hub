// One of the build's flame-retardant certificates, for anyone with one of its pieces' label links (no login).
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { validToken } from "@/lib/piecePublic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  if (!validToken(token) || !/^\d+$/.test(id)) return new Response("Not found", { status: 404 });
  const part = await prisma.buildPart.findUnique({ where: { publicToken: token }, select: { jobId: true, job: { select: { status: true } } } });
  if (!part || part.job.status === "cancelled") return new Response("Not found", { status: 404 });
  const c = await prisma.frCertificate.findFirst({ where: { id: Number(id), jobId: part.jobId }, select: { file: { select: { name: true, mime: true, fileKey: true, data: true } } } });
  if (!c) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(c.file.fileKey, c.file.data).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(c.file.mime, c.file.name, { "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" }) });
}
