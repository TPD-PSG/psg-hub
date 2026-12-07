// The build's project logo (a JobFile of kind "artwork"; the newest is used): on its labels and its
// client paperwork. Anyone working on the build sees it, and so does the build's own client (their
// variation PDFs carry it); PSG staff upload or remove it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, saveFile, removeFile } from "@/lib/storage";
import { workerFor } from "@/lib/pieceServer";
import { packagesView } from "@/lib/packageServer";
import { PHOTO_TYPES } from "@/lib/approvalServer";
import { clientViewer } from "@/lib/clientPortal";

const latest = (jobId: number) => prisma.jobFile.findFirst({ where: { jobId, kind: "artwork" }, orderBy: { createdAt: "desc" } });

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const jobId = Number((await params).jobId);
  const w = await workerFor(jobId);
  if ("error" in w) {
    const c = await clientViewer();
    if ("error" in c || !(await prisma.job.count({ where: { id: jobId, clientId: c.clientId } }))) return new Response("Forbidden", { status: 403 });
  }
  const f = await latest(jobId);
  const bytes = f ? await loadFile(f.fileKey, f.data).catch(() => null) : null;
  if (!f || !bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(f.mime, "artwork", { "Cache-Control": "private, max-age=86400" }) });
}

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  if (!w.staff) return NextResponse.json({ error: "PSG staff set the project logo" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("artwork");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose the logo image" }, { status: 400 });
  if (!PHOTO_TYPES.includes(file.type)) return NextResponse.json({ error: "The logo must be JPEG, PNG or WebP" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "The logo must be under 10 MB" }, { status: 400 });
  const old = await prisma.jobFile.findMany({ where: { jobId: w.job.id, kind: "artwork" }, select: { id: true, fileKey: true } });
  const stored = await saveFile("job-files", file.name || "artwork.png", await file.arrayBuffer(), file.type);
  await prisma.jobFile.create({ data: { jobId: w.job.id, kind: "artwork", name: (file.name || "Artwork").slice(0, 200), mime: file.type, size: file.size, fileKey: stored.key, data: stored.base64, uploadedById: w.userId } });
  for (const o of old) { await prisma.jobFile.delete({ where: { id: o.id } }); await removeFile(o.fileKey).catch(() => {}); }
  return NextResponse.json(await packagesView(w), { status: 201 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  if (!w.staff) return NextResponse.json({ error: "PSG staff set the project logo" }, { status: 403 });
  for (const o of await prisma.jobFile.findMany({ where: { jobId: w.job.id, kind: "artwork" }, select: { id: true, fileKey: true } })) { await prisma.jobFile.delete({ where: { id: o.id } }); await removeFile(o.fileKey).catch(() => {}); }
  return NextResponse.json(await packagesView(w));
}
