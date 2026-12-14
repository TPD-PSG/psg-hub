// Sign out everywhere (14 Dec 2026): every browser and phone signed in as you, this one included
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { endSessions } from "@/lib/endSessions";
import { audit } from "@/lib/audit";

export async function POST() {
  const session = await auth();
  const u = session?.user as { id?: string; name?: string | null } | undefined;
  const me = Number(u?.id);
  if (!Number.isInteger(me)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await endSessions(me);
  await audit({ area: "users", action: "signed out everywhere", targetType: "user", targetId: me, label: u?.name || "Their own login" }, session);
  return NextResponse.json({ ok: true });
}
