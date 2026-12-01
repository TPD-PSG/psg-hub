// A Final Approval photo: served to PSG staff in the workshop's space, staff logins on the build,
// and the build's designer (their login, or their private link with ?t=). Checks its own access,
// so the proxy lets it through without a login.
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { workerFor } from "@/lib/pieceServer";
import { designerByToken, designerByLogin } from "@/lib/sampleServer";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const r = /^\d+$/.test(id) ? await prisma.pieceApprovalRound.findUnique({ where: { id: Number(id) }, select: { fileKey: true, data: true, mime: true, approval: { select: { part: { select: { jobId: true } } } } } }) : null;
  if (!r) return new Response("Not found", { status: 404 });
  const jobId = r.approval.part.jobId;
  const token = new URL(req.url).searchParams.get("t");
  let ok = false;
  if (token) ok = (await designerByToken(token))?.jobId === jobId;
  else {
    const u = (await auth())?.user as { id?: string } | undefined;
    if (!u?.id) return new Response("Unauthorized", { status: 401 });
    ok = !!(await designerByLogin(jobId)) || !("error" in (await workerFor(jobId)));
  }
  if (!ok) return new Response("Forbidden", { status: 403 });
  const bytes = await loadFile(r.fileKey, r.data).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(r.mime, "piece", { "Cache-Control": "private, max-age=604800, immutable" }) });
}
