// PSG Hub / TWS Hub apps (9 Dec 2026): the phones signed in as you (admins: ?userId= for anyone's).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { appDeviceFromRequest } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const asked = Number(new URL(req.url).searchParams.get("userId"));
  const userId = asked && u.role === "admin" ? asked : Number(u.id);
  const here = await appDeviceFromRequest(req);
  const rows = await prisma.appDevice.findMany({ where: { userId, revokedAt: null }, orderBy: { lastUsedAt: "desc" }, select: { id: true, app: true, name: true, platform: true, createdAt: true, lastUsedAt: true, pushToken: true } });
  return NextResponse.json({ devices: rows.map(({ pushToken, ...r }) => ({ ...r, push: !!pushToken, thisPhone: r.id === here?.deviceId })) });
}
