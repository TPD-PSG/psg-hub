// The QR code on a place's label: it holds the place's code (LOC-0001), which the Hub's scanner reads.
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { staffForEntity } from "@/lib/rentalAccess";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const l = await prisma.rentalLocation.findUnique({ where: { id: parseInt((await params).id) || 0 }, select: { code: true, site: { select: { entityId: true } } } });
  if (!l) return new Response("Not found", { status: 404 });
  const a = await staffForEntity(l.site.entityId);
  if ("error" in a) return a.error;
  const png = await QRCode.toBuffer(l.code, { type: "png", width: 360, margin: 1, errorCorrectionLevel: "Q" });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" } });
}
