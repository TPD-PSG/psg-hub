// Money owed: mark an invoice or PM fee stage paid (on the day given, else today). Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { parseOwedKey } from "@/lib/moneyOwed";
import { toDate } from "@/lib/parse";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const k = parseOwedKey(b.key);
  if (!k) return NextResponse.json({ error: "Which invoice?" }, { status: 400 });
  const when = (typeof b.date === "string" && b.date ? toDate(b.date) : null) ?? new Date();
  if (when.getTime() > Date.now() + 86400e3) return NextResponse.json({ error: "It can't be paid in the future" }, { status: 400 });
  const n = k.kind === "inv"
    ? await prisma.companyInvoice.updateMany({ where: { id: k.id, type: "sales", status: { not: "paid" } }, data: { status: "paid", paidAt: when } })
    : await prisma.feeStage.updateMany({ where: { id: k.id, paidAt: null }, data: { paidAt: when } });
  if (!n.count) return NextResponse.json({ error: "It's already paid, or it's gone" }, { status: 409 });
  await prisma.moneyChase.create({ data: { key: `${k.kind}:${k.id}`, kind: "note", text: `Marked paid (${when.toISOString().slice(0, 10)})`, byId: who.userId } });
  return NextResponse.json({ ok: true });
}
