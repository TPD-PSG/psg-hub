// The Friday offers email (stage 5): a 1×1 picture in the email, to count it as opened (the first time).
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (/^[A-Za-z0-9_-]{16,64}$/.test(token)) await prisma.rentalEmailSend.updateMany({ where: { token, openedAt: null }, data: { openedAt: new Date() } }).catch(() => null);
  return new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, max-age=0" } });
}
