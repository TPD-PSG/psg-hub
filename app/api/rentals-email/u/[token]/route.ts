// The Friday offers email (stage 5): unsubscribe. POST from the unsubscribe page (one button), so mail
// scanners opening the link can't unsubscribe anyone by accident. Quote and hire emails carry on.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const s = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await prisma.rentalEmailSend.findUnique({ where: { token }, select: { to: true } }) : null;
  if (!s) return NextResponse.json({ error: "That link isn't valid any more. Reply to the email and we'll take you off." }, { status: 404 });
  await prisma.rentalEmailOptOut.upsert({ where: { email: s.to }, create: { email: s.to }, update: {} });
  return NextResponse.json({ ok: true, email: s.to });
}
