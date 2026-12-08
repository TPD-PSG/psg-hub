// Replacing TeamTrack, stage 1c (7 Dec 2026): the private link emailed when a sign-up is approved. No login.
// GET: whose link it is (first name only). POST: their private details, stored encrypted; the link
// then stops working. From 8 Dec 2026 they can add their bank details too (optional): saved on the supplier
// record Finance pays them through, and Finance is told to check them by phone.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyPrivate } from "@/lib/crewPrivateCore";
import { loadPrivate, logPrivate, savePrivate } from "@/lib/crewPrivate";
import { PRIVATE_LABELS } from "@/lib/crewPrivateCore";
import { checkBank } from "@/lib/wiseCsv";
import { anyBank, saveOwnBank } from "@/lib/crewOwnBank";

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
  const body = await req.json().catch(() => ({}));
  const before = await loadPrivate(c.id);
  const r = applyPrivate(before.details, body);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  // Bank details are optional, but if any box is filled in they must all be right (checked before anything saves)
  const bank = anyBank(body.bank) ? body.bank : null;
  if (bank) {
    const ok = checkBank(bank);
    if ("error" in ok) return NextResponse.json({ error: String(ok.error).replace("their bank account", "your bank account") }, { status: 400 });
  }
  await savePrivate(c.id, 0, r.details);
  await logPrivate(c.id, 0, "changed", `added by ${c.name} through their link: ${r.changed.map(k => PRIVATE_LABELS[k]).join(", ") || "nothing"}`);
  if (bank) await saveOwnBank(c.id, bank);
  await prisma.crew.update({ where: { id: c.id }, data: { detailsToken: null, detailsUntil: null } });
  return NextResponse.json({ ok: true });
}
