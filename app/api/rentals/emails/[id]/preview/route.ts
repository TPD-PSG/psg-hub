// The Friday email as it stands (stage 5), as an HTML page for the preview: ?as=<email> shows it as
// that recipient gets it (their name and kit they hired before).
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound } from "@/lib/rentalAccess";
import { recipientsNow, renderFor } from "@/lib/rentalEmail";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseInt((await params).id);
  const e = Number.isInteger(id) ? await prisma.rentalEmail.findUnique({ where: { id }, include: { entity: { select: { slug: true } } } }) : null;
  if (!e?.entity.slug) return notFound();
  const a = await staffForEntity(e.entityId);
  if ("error" in a) return a.error;
  const as = new URL(req.url).searchParams.get("as")?.toLowerCase() ?? "";
  const r = as ? (await recipientsNow(e.entityId)).find(x => x.to === as) : null;
  const html = await renderFor(e, e.entity.slug, { to: r?.to ?? "", name: r?.name ?? null, clientId: r?.clientId ?? null, hired: r?.hired ?? false, token: null });
  return new Response(`<!doctype html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:0;background:#f4f5f7;padding:16px">${html}</body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "script-src 'none'" } });
}
