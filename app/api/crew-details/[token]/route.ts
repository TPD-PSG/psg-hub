// Replacing TeamTrack, stage 1c (7 Dec 2026): the private link emailed when a sign-up is approved. No login.
// GET: whose link it is (first name only). POST: their private details, stored encrypted; the link
// then stops working. Bank details aren't taken here: Finance sets those up and checks them by phone.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyPrivate } from "@/lib/crewPrivateCore";
import { loadPrivate, logPrivate, savePrivate } from "@/lib/crewPrivate";
import { PRIVATE_LABELS } from "@/lib/crewPrivateCore";

export const dynamic = "force-dynamic";

async function find(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const c = await prisma.crew.findUnique({ where: { detailsToken: token }, select: { id: true, name: true, detailsUntil: true } });
  return c && c.detailsUntil && c.detailsUntil > new Date() ? c : null;
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const c = await find((await params).token);
  if (!c) return NextResponse.json({ error: "This link has run out or has already been used" }, { status: 404 });
  return NextResponse.json({ firstName: c.name.split(/\s+/)[0] });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const c = await find((await params).token);
  if (!c) return NextResponse.json({ error: "This link has run out or has already been used" }, { status: 404 });
  const before = await loadPrivate(c.id);
  const r = applyPrivate(before.details, await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  await savePrivate(c.id, 0, r.details);
  await logPrivate(c.id, 0, "changed", `added by ${c.name} through their link: ${r.changed.map(k => PRIVATE_LABELS[k]).join(", ") || "nothing"}`);
  await prisma.crew.update({ where: { id: c.id }, data: { detailsToken: null, detailsUntil: null } });
  return NextResponse.json({ ok: true });
}
