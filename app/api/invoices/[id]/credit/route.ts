// Raises a draft credit note against an issued sales invoice (6 Dec 2026): by default for all of it
// (its lines copied), or { amount, reason } for part of it at the invoice's main VAT rate. It counts
// against the invoice once it's given a number. POST
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { money } from "@/lib/parse";
import { saveLines } from "@/lib/salesInvoices";
import { fmtMoney } from "@/lib/format";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await prisma.companyInvoice.findUnique({
    where: { id: Number((await params).id) },
    include: { lines: { orderBy: { sortOrder: "asc" } }, creditNotes: { where: { status: { not: "void" } }, select: { netAmount: true, vatAmount: true } } },
  });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.type !== "sales" || inv.kind === "credit") return NextResponse.json({ error: "Credit notes are raised against a sales invoice" }, { status: 400 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void, so there's nothing to credit" }, { status: 409 });
  if (!inv.number) return NextResponse.json({ error: "It hasn't been issued yet: change or delete the draft instead" }, { status: 400 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const reason = typeof b.reason === "string" && b.reason.trim() ? b.reason.trim().slice(0, 300) : null;
  const credited = inv.creditNotes.reduce((s, c) => s + c.netAmount + c.vatAmount, 0);
  const room = Math.round((inv.netAmount + inv.vatAmount - credited) * 100) / 100;
  if (room <= 0) return NextResponse.json({ error: "It's already fully credited" }, { status: 409 });

  let lines: { description: string; quantity: number; unitPrice: number; vatRate: number }[];
  const amount = b.amount === undefined || b.amount === "" ? null : money(b.amount);
  if (amount !== null) {
    // Part of it, as a gross amount, at the invoice's VAT rate
    const rate = inv.netAmount > 0 ? Math.round((inv.vatAmount / inv.netAmount) * 100) : 0;
    const vatRate = [20, 5, 0].includes(rate) ? rate : 20;
    if (!amount || amount <= 0) return NextResponse.json({ error: "Put in how much to credit" }, { status: 400 });
    if (amount > room + 0.005) return NextResponse.json({ error: `That's more than the ${fmtMoney(room)} that can still be credited` }, { status: 400 });
    const net = Math.round((amount / (1 + vatRate / 100)) * 100) / 100;
    lines = [{ description: reason ?? `Credit against invoice ${inv.number}`, quantity: 1, unitPrice: net, vatRate }];
  } else {
    if (credited > 0) return NextResponse.json({ error: "Part of it has been credited already: put in the amount to credit" }, { status: 400 });
    lines = inv.lines.length
      ? inv.lines.map(l => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, vatRate: l.vatRate, nominalCode: l.nominalCode }))
      : [{ description: inv.description, quantity: 1, unitPrice: inv.netAmount, vatRate: inv.netAmount > 0 ? Math.round((inv.vatAmount / inv.netAmount) * 100) : 0 }];
    if (!inv.lines.length && ![20, 5, 0].includes(lines[0].vatRate)) lines[0].vatRate = 20;
  }
  const cn = await prisma.companyInvoice.create({
    data: {
      type: "sales", kind: "credit", status: "draft", creditForId: inv.id, party: inv.party, clientId: inv.clientId, entityId: inv.entityId,
      production: inv.production, reference: inv.reference, description: reason ?? `Credit note for invoice ${inv.number}`,
      netAmount: 0, vatAmount: 0, notes: reason,
      nominalCode: inv.nominalCode, // credits go back to the same code (7 Dec 2026)
    },
  });
  const saved = await saveLines(cn.id, lines);
  // Lines from a typed-in invoice may not land on the penny: keep the credit to what's on the invoice
  if (amount === null && saved && Math.abs(saved.netAmount + saved.vatAmount - (inv.netAmount + inv.vatAmount)) > 0.001 && !inv.lines.length) {
    await prisma.companyInvoice.update({ where: { id: cn.id }, data: { netAmount: inv.netAmount, vatAmount: inv.vatAmount } });
  }
  await logInvoice(cn.id, "created", who.userId, { detail: `Credit note drafted against invoice ${inv.number}${reason ? `: ${reason}` : ""}` });
  await logInvoice(inv.id, "credited", who.userId, { detail: `Credit note drafted against it${amount !== null ? ` for £${amount.toFixed(2)}` : " for the whole invoice"}` });
  return NextResponse.json(await prisma.companyInvoice.findUnique({ where: { id: cn.id } }), { status: 201 });
}
