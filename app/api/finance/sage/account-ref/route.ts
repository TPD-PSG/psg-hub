// Set a client's or supplier's Sage 50 account code (6 Dec 2026), from the Sage export screen.
// POST { type: "sales" | "purchase", id, ref }. Up to 8 letters or numbers, as Sage allows.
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
  if (b.type === "sales") {
    if (!(await prisma.client.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const clash = await prisma.client.findFirst({ where: { accountRef: ref, id: { not: id } }, select: { name: true } });
    if (clash) return NextResponse.json({ error: `${clash.name} already has the Sage code ${ref}` }, { status: 409 });
    await prisma.client.update({ where: { id }, data: { accountRef: ref } });
  } else if (b.type === "purchase") {
    if (!(await prisma.supplier.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const clash = await prisma.supplier.findFirst({ where: { accountRef: ref, id: { not: id } }, select: { name: true } });
    if (clash) return NextResponse.json({ error: `${clash.name} already has the Sage code ${ref}` }, { status: 409 });
    await prisma.supplier.update({ where: { id }, data: { accountRef: ref } });
  } else {
    return NextResponse.json({ error: "Say whether it's a client or a supplier" }, { status: 400 });
  }
  return NextResponse.json({ ref });
}
