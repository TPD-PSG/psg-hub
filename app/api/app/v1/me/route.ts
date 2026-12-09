// PSG Hub / TWS Hub apps (9 Dec 2026): who's signed in, which apps they use, and what they can open,
// so the app can build its tabs. The server still checks every request.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { appDeviceFromRequest, appMe } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth();
  const id = Number((session?.user as { id?: string } | undefined)?.id);
  if (!id) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const d = await appDeviceFromRequest(req);
  const me = await appMe(id, d?.app ?? null);
  if (!me) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (d && !me.apps.includes(d.app)) return NextResponse.json({ error: "Your login doesn't use this app any more." }, { status: 403 });
  return NextResponse.json(me);
}
