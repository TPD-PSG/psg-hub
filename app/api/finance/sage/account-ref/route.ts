// Set a client's or supplier's Sage 50 account code (6 Dec 2026), from the Sage export screen.
// POST { type: "sales" | "purchase", id, ref, book }. Up to 8 letters or numbers, as Sage allows.
// book "tws" (13 Dec 2026) sets their code in TWS's own Sage company. isNew (13 Dec 2026): the code is for an
// account Sage doesn't have yet, so the next export sets it up; otherwise it's their code already in Sage.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { cleanAccountRef } from "@/lib/sageCore";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const raw = typeof b.ref === "string" ? b.ref.trim() : "";
  if (raw.replace(/[^A-Za-z0-9]/g, "").length > 8) return NextResponse.json({ error: "Sage account codes are up to 8 letters or numbers" }, { status: 400 });
  const ref = cleanAccountRef(raw);
  if (!ref) return NextResponse.json({ error: "Put in their Sage account code, e.g. HACKNEY" }, { status: 400 });
  const tws = b.book === "tws";
  const field = tws ? "twsAccountRef" : "accountRef";
  const isNew = tws ? "twsSageNew" : "sageNew";
  const data = { [field]: ref, [isNew]: b.isNew === true };
  const sage = tws ? "TWS Sage code" : "Sage code";
  if (b.type === "sales") {
    if (!(await prisma.client.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const clash = await prisma.client.findFirst({ where: { [field]: ref, id: { not: id } }, select: { name: true } });
    if (clash) return NextResponse.json({ error: `${clash.name} already has the ${sage} ${ref}` }, { status: 409 });
    await prisma.client.update({ where: { id }, data });
  } else if (b.type === "purchase") {
    if (!(await prisma.supplier.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const clash = await prisma.supplier.findFirst({ where: { [field]: ref, id: { not: id } }, select: { name: true } });
    if (clash) return NextResponse.json({ error: `${clash.name} already has the ${sage} ${ref}` }, { status: 409 });
    await prisma.supplier.update({ where: { id }, data });
  } else {
    return NextResponse.json({ error: "Say whether it's a client or a supplier" }, { status: 400 });
  }
  return NextResponse.json({ ref });
}
