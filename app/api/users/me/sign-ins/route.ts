// Sign-in activity (14 Dec 2026): your own recent sign-ins and wrong tries, and the phones signed in as you
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { SIGN_IN_DAYS } from "@/lib/signIns";

export async function GET() {
  const session = await auth();
  const id = Number((session?.user as { id?: string } | undefined)?.id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const since = new Date(Date.now() - SIGN_IN_DAYS * 86400e3);
  const [signIns, phones] = await Promise.all([
    prisma.userSignIn.findMany({ where: { userId: id, at: { gte: since } }, orderBy: { at: "desc" }, take: 40, select: { id: true, at: true, kind: true, ok: true, why: true, ip: true, device: true } }),
    prisma.appDevice.findMany({ where: { userId: id, revokedAt: null }, orderBy: { lastUsedAt: "desc" }, select: { id: true, app: true, name: true, platform: true, createdAt: true, lastUsedAt: true } }),
  ]);
  return NextResponse.json({ signIns, phones, days: SIGN_IN_DAYS });
}
