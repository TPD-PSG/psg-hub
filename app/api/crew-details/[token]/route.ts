// Replacing TeamTrack, stage 1c (7 Dec 2026): the private link emailed when a sign-up is approved. No login.
// GET: whose link it is (first name only). POST: their private details, stored encrypted; the link
// then stops working. From 8 Dec 2026 they can add their bank details too (optional): saved on the supplier
// record Finance pays them through, and Finance is told to check them by phone. Also from 8 Dec: their public
// liability insurance and a copy of the certificate, required unless we already have some in date. The form
// is sent as multipart (a "json" field plus "insuranceFile"); plain JSON still works when no file is needed.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyPrivate } from "@/lib/crewPrivateCore";
import { loadPrivate, logPrivate, savePrivate } from "@/lib/crewPrivate";
import { PRIVATE_LABELS } from "@/lib/crewPrivateCore";
import { checkBank } from "@/lib/wiseCsv";
import { anyBank, saveOwnBank } from "@/lib/crewOwnBank";
import { insuranceInDate, readInsurance } from "@/lib/crewInsuranceCore";
import { checkCertificate, saveOwnInsurance } from "@/lib/crewInsurance";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

async function find(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const c = await prisma.crew.findUnique({ where: { detailsToken: token }, select: { id: true, name: true, detailsUntil: true, insuranceProvider: true, insuranceExpiry: true } });
  return c && c.detailsUntil && c.detailsUntil > new Date() ? c : null;
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const c = await find((await params).token);
  if (!c) return NextResponse.json({ error: "This link has run out or has already been used" }, { status: 404 });
  const onFile = insuranceInDate(c.insuranceExpiry);
  return NextResponse.json({
    firstName: c.name.split(/\s+/)[0],
    // Insurance is asked for unless there's some in date already (then they can still add a newer one)
    insurance: { needed: !onFile, onFile: onFile ? `${c.insuranceProvider ?? "Insurance"}, runs out ${fmtDate(c.insuranceExpiry)}` : null },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const c = await find((await params).token);
  if (!c) return NextResponse.json({ error: "This link has run out or has already been used" }, { status: 404 });
  let body: Record<string, unknown> = {};
  let certificate: unknown = null;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    try { body = JSON.parse(String(form?.get("json") ?? "{}")); } catch { body = {}; }
    certificate = form?.get("insuranceFile") ?? null;
  } else body = await req.json().catch(() => ({}));
  const before = await loadPrivate(c.id);
  const r = applyPrivate(before.details, body);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  // Bank details are optional, but if any box is filled in they must all be right (checked before anything saves)
  const bank = anyBank(body.bank) ? body.bank : null;
  if (bank) {
    const ok = checkBank(bank);
    if ("error" in ok) return NextResponse.json({ error: String(ok.error).replace("their bank account", "your bank account") }, { status: 400 });
  }
  // Insurance: needed unless there's some in date on file; if they started filling it in, it must be complete
  const ins = (body.insurance && typeof body.insurance === "object" ? body.insurance : null) as Record<string, unknown> | null;
  const started = !!ins && ["provider", "policyNo", "coverType", "expiresAt"].some(k => String(ins[k] ?? "").trim() !== "");
  let insurance = null as null | { data: Parameters<typeof saveOwnInsurance>[1]; file: File };
  if (started || !insuranceInDate(c.insuranceExpiry)) {
    const i = readInsurance(ins);
    if ("error" in i) return NextResponse.json({ error: i.error }, { status: 400 });
    const f = checkCertificate(certificate);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    insurance = { data: i.insurance, file: f.file };
  }
  await savePrivate(c.id, 0, r.details);
  await logPrivate(c.id, 0, "changed", `added by ${c.name} through their link: ${r.changed.map(k => PRIVATE_LABELS[k]).join(", ") || "nothing"}`);
  if (bank) await saveOwnBank(c.id, bank);
  if (insurance) await saveOwnInsurance(c.id, insurance.data, insurance.file);
  await prisma.crew.update({ where: { id: c.id }, data: { detailsToken: null, detailsUntil: null } });
  return NextResponse.json({ ok: true });
}
