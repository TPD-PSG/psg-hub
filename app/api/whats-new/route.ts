// What's new (Dec 2026): GET the release notes this person can see (newest first), or ?unseen=1 for
// whether there's anything new since they last looked (the dot on Help). POST marks them seen.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasUnseen, notesFor } from "@/lib/whatsNew";

export const dynamic = "force-dynamic";

async function me() {
  const id = Number(((await auth())?.user as { id?: string } | undefined)?.id);
  if (!id) return null;
  return prisma.user.findUnique({ where: { id }, select: { id: true, role: true, permissions: true, whatsNewSeenAt: true, deactivatedAt: true } });
}

export async function GET(req: Request) {
  const u = await me();
  if (!u || u.deactivatedAt) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role === "client") return NextResponse.json(new URL(req.url).searchParams.get("unseen") ? { unseen: false } : { error: "Not for client logins" }, { status: new URL(req.url).searchParams.get("unseen") ? 200 : 403 });
  if (new URL(req.url).searchParams.get("unseen")) return NextResponse.json({ unseen: await hasUnseen(u) });
  return NextResponse.json({ ...(await notesFor(u)), seenAt: u.whatsNewSeenAt?.toISOString() ?? null });
}

export async function POST() {
  const u = await me();
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await prisma.user.update({ where: { id: u.id }, data: { whatsNewSeenAt: new Date() } });
  return NextResponse.json({ ok: true });
}
