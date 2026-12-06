// Finance (6 Dec 2026): a client's or supplier's payment terms in days (blank = 30).
// PATCH { type, id, termsDays }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { termsOf } from "@/lib/invoiceParties";

export async function PATCH(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = Number(b.id);
  const days = termsOf(b.termsDays ?? null);
  if (b.termsDays !== null && b.termsDays !== "" && days === null) return NextResponse.json({ error: "Terms are a number of days, 0 to 365" }, { status: 400 });
  const data = { paymentTermsDays: days ?? null };
  const r = b.type === "sales" ? await prisma.client.updateMany({ where: { id }, data })
    : b.type === "purchase" ? await prisma.supplier.updateMany({ where: { id }, data }) : { count: 0 };
  if (!r.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true, termsDays: data.paymentTermsDays });
}
