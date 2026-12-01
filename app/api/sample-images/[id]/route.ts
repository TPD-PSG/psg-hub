// A sample image: served to PSG staff in the workshop's space, staff logins on the build, and to the build's designer (by
// their private link, ?t=, or their login) once its round has been sent to them. Staff change its
// caption and tags, or remove it before its round is sent.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, removeFile } from "@/lib/storage";
import { canSeeCompanyRecord } from "@/lib/spaces";
import { cleanTags } from "@/lib/samples";
import { workerFor } from "@/lib/pieceServer";
import { samplesFor, jobForSampler, designerByToken, designerByLogin } from "@/lib/sampleServer";

const load = (id: string) => (/^\d+$/.test(id) ? prisma.sampleImage.findUnique({ where: { id: Number(id) }, select: { id: true, round: true, fileKey: true, data: true, mime: true, sample: { select: { id: true, jobId: true, round: true, status: true, job: { select: { entityId: true } }, rounds: { select: { round: true } } } } } }) : null);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const img = await load((await params).id);
  if (!img) return new Response("Not found", { status: 404 });
  const token = new URL(req.url).searchParams.get("t");
  const sent = img.sample.rounds.some(r => r.round === img.round);
  let ok = false;
  if (token) ok = sent && (await designerByToken(token))?.jobId === img.sample.jobId;
  else {
    const u = (await auth())?.user as { id?: string; role?: string } | undefined;
    if (!u?.id) return new Response("Unauthorized", { status: 401 });
    ok = ((u.role === "admin" || u.role === "member") && !!img.sample.job.entityId && (await canSeeCompanyRecord({ id: Number(u.id), role: u.role }, img.sample.job.entityId)))
      || (sent && !!(await designerByLogin(img.sample.jobId)))
      // staff logins on the build see its approved samples (Scenic stage)
      || (u.role === "freelancer" && !("error" in (await workerFor(img.sample.jobId))));
  }
  if (!ok) return new Response("Forbidden", { status: 403 });
  const bytes = await loadFile(img.fileKey, img.data).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(img.mime, "sample", { "Cache-Control": "private, max-age=604800, immutable" }) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const img = await load((await params).id);
  if (!img) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await jobForSampler(String(img.sample.jobId));
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if ("tags" in b) { const t = cleanTags(b.tags); data.tags = t.length ? JSON.stringify(t) : null; }
  if ("caption" in b) data.caption = typeof b.caption === "string" && b.caption.trim() ? b.caption.trim().slice(0, 200) : null;
  await prisma.sampleImage.update({ where: { id: img.id }, data });
  return NextResponse.json(await samplesFor(img.sample.jobId, o.staff));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const img = await load((await params).id);
  if (!img) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await jobForSampler(String(img.sample.jobId));
  if ("error" in o) return o.error;
  if (img.sample.rounds.some(r => r.round === img.round)) return NextResponse.json({ error: "This image has been sent to the designer, so it stays" }, { status: 409 });
  await prisma.sampleImage.delete({ where: { id: img.id } });
  await removeFile(img.fileKey).catch(() => {});
  return NextResponse.json(await samplesFor(img.sample.jobId, o.staff));
}
