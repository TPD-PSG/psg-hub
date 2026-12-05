// The logo of the company the work is for, on a crew member's offer link (no login, 6 Dec 2026).
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";

const LOGO = { select: { logoKey: true, logoData: true, logoMime: true } } as const;

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const o = /^[A-Za-z0-9_-]{20,64}$/.test(token)
    ? await prisma.crewOffer.findUnique({ where: { token }, select: { job: { select: { hire: { select: { entity: LOGO } }, production: { select: { entity: LOGO } } } } } })
    : null;
  const e = o?.job.hire?.entity ?? o?.job.production?.entity;
  if (!e?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(e.logoMime, "logo", { "Cache-Control": "private, max-age=86400" }) });
}
