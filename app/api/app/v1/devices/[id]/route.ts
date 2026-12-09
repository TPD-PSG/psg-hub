// PSG Hub / TWS Hub apps (9 Dec 2026): end one of your phones' sign-in (lost phone). Admins can end anyone's.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { endDevice } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const ok = await endDevice(Number((await params).id), { userId: Number(u.id), role: u.role ?? "member" });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
