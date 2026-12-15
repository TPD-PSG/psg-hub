// The QR code on a stock item's label (8 Dec 2026): it holds the item's code, which the Hub's scanner
// reads when booking out to a build or counting in a stock take.
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { requirePoUser } from "@/lib/purchaseOrders";
import { canSeeCompanyRecord } from "@/lib/spaces";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requirePoUser({ materials: true });
  if ("error" in u) return u.error;
  const item = await prisma.stockItem.findUnique({ where: { id: parseInt((await params).id) || 0 }, select: { code: true, entityId: true } });
  if (!item?.code) return new Response("Not found", { status: 404 });
  if (!(await canSeeCompanyRecord({ id: u.userId, role: u.role }, item.entityId))) return new Response("Not yours", { status: 403 });
  const png = await QRCode.toBuffer(item.code, { type: "png", width: 360, margin: 1, errorCorrectionLevel: "Q" });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" } });
}
