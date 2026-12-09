// PSG Hub / TWS Hub apps (9 Dec 2026): this phone's Expo push token (null = stop pushing to it).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appDeviceFromRequest } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = await appDeviceFromRequest(req);
  if (!d) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { token?: unknown };
  const token = b.token === null ? null : typeof b.token === "string" && /^(Expo|Exponent)PushToken\[[^\]]{1,200}\]$/.test(b.token) ? b.token : undefined;
  if (token === undefined) return NextResponse.json({ error: "Not a push token" }, { status: 400 });
  // One phone, one token: take it off any other sign-in that had it
  if (token) await prisma.appDevice.updateMany({ where: { pushToken: token, id: { not: d.deviceId } }, data: { pushToken: null } });
  await prisma.appDevice.update({ where: { id: d.deviceId }, data: { pushToken: token } });
  return NextResponse.json({ ok: true });
}
