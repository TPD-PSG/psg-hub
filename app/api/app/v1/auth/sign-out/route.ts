// PSG Hub / TWS Hub apps (9 Dec 2026): sign this phone out. Its token stops working and it gets no more push.
import { NextResponse } from "next/server";
import { appDeviceFromRequest, endDevice } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = await appDeviceFromRequest(req);
  if (!d) return NextResponse.json({ ok: true }); // already signed out
  const u = d.session.user as { id: string; role: string };
  await endDevice(d.deviceId, { userId: Number(u.id), role: u.role });
  return NextResponse.json({ ok: true });
}
