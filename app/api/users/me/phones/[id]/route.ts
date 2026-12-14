// Sign one of your phones out of the PSG Hub / TWS Hub app from the website (14 Dec 2026)
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { endDevice } from "@/lib/appAuth";

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const u = session?.user as { id?: string } | undefined;
  const me = Number(u?.id);
  if (!Number.isInteger(me)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Only your own phones here, admins included (they end other people's from Admin › Users)
  const ok = await endDevice(Number((await params).id), { userId: me, role: "member" });
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
