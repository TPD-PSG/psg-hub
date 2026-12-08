// Replacing TeamTrack, stage 1b (7 Dec 2026): a person's private details. GET shows them (and logs that
// you looked): everything for admins and the Finance people named in Admin, medical and diet for the
// PM of a job they're on, nothing for anyone else. PUT changes them (admins and named Finance only).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { applyPrivate, medicalOnly, PRIVATE_LABELS, privateAccess } from "@/lib/crewPrivateCore";
import { isTheirPm, loadPrivate, logPrivate, namedViewers, privateLog, savePrivate } from "@/lib/crewPrivate";
import { banksFor } from "@/lib/supplierBank";
import { resendDetailsLink } from "@/lib/crewSignup";

export const dynamic = "force-dynamic";

async function who(raw: string) {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string };
  const userId = Number(u.id);
  const crewId = Number(raw);
  const crew = Number.isInteger(crewId) ? await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, supplierId: true, supplier: { select: { id: true, name: true } } } }) : null;
  if (!crew) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const named = await namedViewers();
  const role = u.role ?? "";
  const quick = privateAccess({ role, id: userId }, named, false);
  const access = quick === "all" ? "all" : privateAccess({ role, id: userId }, named, await isTheirPm(userId, crewId));
  return { userId, crew, access };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who((await params).id);
  if ("error" in w) return w.error;
  if (w.access === "none") return NextResponse.json({ access: "none" });
  // ?peek=1 only says what you could see, without opening (or logging) anything
  if (req.nextUrl.searchParams.get("peek")) return NextResponse.json({ access: w.access });
  const p = await loadPrivate(w.crew.id);
  if (w.access === "medical") {
    await logPrivate(w.crew.id, w.userId, "viewed_medical");
    return NextResponse.json({ access: "medical", details: medicalOnly(p.details) });
  }
  await logPrivate(w.crew.id, w.userId, "viewed");
  const bank = w.crew.supplierId ? (await banksFor([w.crew.supplierId])).get(w.crew.supplierId) ?? null : null;
  return NextResponse.json({
    access: "all", details: p.details, unreadable: p.unreadable, updatedAt: p.updatedAt, updatedBy: p.updatedBy,
    supplier: w.crew.supplier, bank: bank && { accountName: bank.accountName, sortCode: bank.sortCode, masked: bank.masked, recent: bank.recent, changedAt: bank.changedAt, byThemselves: bank.byThemselves, needsCheck: bank.needsCheck },
    log: await privateLog(w.crew.id),
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who((await params).id);
  if ("error" in w) return w.error;
  if (w.access !== "all") return NextResponse.json({ error: "Only directors and the Finance people named in Admin can change private details" }, { status: 403 });
  const before = await loadPrivate(w.crew.id);
  if (before.unreadable) return NextResponse.json({ error: "The saved details can't be opened (the Hub's secret key has changed), so they can't be changed here" }, { status: 409 });
  const r = applyPrivate(before.details, await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (r.changed.length) {
    await savePrivate(w.crew.id, w.userId, r.details);
    await logPrivate(w.crew.id, w.userId, "changed", r.changed.map(k => PRIVATE_LABELS[k]).join(", "));
  }
  const p = await loadPrivate(w.crew.id);
  return NextResponse.json({ access: "all", details: p.details, updatedAt: p.updatedAt, updatedBy: p.updatedBy, changed: r.changed.length, log: await privateLog(w.crew.id) });
}

// POST { action: "send_link" } (8 Dec 2026): email them a fresh link to add their private details.
// Same people as changing them; logged like a look or a change.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who((await params).id);
  if ("error" in w) return w.error;
  if (w.access !== "all") return NextResponse.json({ error: "Only directors and the Finance people named in Admin can send the details link" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b?.action !== "send_link") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const r = await resendDetailsLink(w.crew.id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  await logPrivate(w.crew.id, w.userId, "link_sent", r.email);
  return NextResponse.json({ ok: true, emailed: r.emailed, email: r.email, until: r.until });
}
