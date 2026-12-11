// The Friday offers email (stage 5): every link in it comes here first, to count the click, then goes
// on to the PSG website (never anywhere else) marked with the email, so a quote sent from there counts.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SITE, markedLink, safeSiteLink } from "@/lib/rentalEmailCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const target = safeSiteLink(new URL(req.url).searchParams.get("u")) ?? new URL(`${SITE()}/rentals`);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return NextResponse.redirect(target.toString(), 302);
  const s = await prisma.rentalEmailSend.findUnique({ where: { token }, select: { id: true, openedAt: true, clickedAt: true } }).catch(() => null);
  if (!s) return NextResponse.redirect(target.toString(), 302);
  const now = new Date();
  // A click means it was opened too (pictures are often blocked)
  await prisma.rentalEmailSend.update({ where: { id: s.id }, data: { clicks: { increment: 1 }, clickedAt: s.clickedAt ?? now, openedAt: s.openedAt ?? now } }).catch(() => null);
  return NextResponse.redirect(markedLink(target, token), 302);
}
