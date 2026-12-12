// The Wise bank feed (13 Dec 2026). GET: whether it's on, and money in (new first) with suggested
// invoices. POST { action: "check" }: read Wise now (Finance). POST { action: "key", replace? }: make the
// Hub's signing key and show its public half to add in Wise (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { addCsvLines, checkWise, makeWiseKey, setWiseEntity, wiseStatus } from "@/lib/wiseFeed";
import { autoReconcile } from "@/lib/bankMatch";
import { payeeKey, suggest, suggestOut, wiseCsvLines, type OpenBill, type OpenInv, type SpentExp } from "@/lib/wiseCore";
import { parseCsv } from "@/lib/teamtrackImportCore";

export const dynamic = "force-dynamic";
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const [status, fresh, done, entities] = await Promise.all([
    wiseStatus(),
    prisma.bankLine.findMany({ where: { status: "new" }, orderBy: { date: "desc" }, take: 300 }),
    prisma.bankLine.findMany({ where: { status: { not: "new" } }, orderBy: { doneAt: "desc" }, take: 80, omit: { receiptFile: true }, include: { invoice: { select: { id: true, number: true, party: true, reference: true } } } }),
    prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, bankWithId: true } }),
  ]);
  const freshIn = fresh.filter(l => l.direction !== "out"), freshOut = fresh.filter(l => l.direction === "out");
  const open: OpenInv[] = freshIn.length ? (await prisma.companyInvoice.findMany({
    where: { type: "sales", kind: "invoice", number: { not: null }, status: { notIn: ["void", "paid", "draft"] } },
    select: { id: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, client: { select: { name: true, accountRef: true } } }, take: 3000,
  })).map(i => ({ id: i.id, number: i.number!, party: i.party, left: r2(i.netAmount + i.vatAmount - i.paidAmount), clientName: i.client?.name ?? null, accountRef: i.client?.accountRef ?? null })).filter(i => i.left > 0) : [];
  // Money out (13 Dec 2026): supplier invoices still owed, or paid in the last 90 days and not yet ticked
  // off against the bank; expenses not yet matched, dated near the payments
  let bills: OpenBill[] = [], exps: SpentExp[] = [];
  const rules = new Map<string, { nominalCode: string; taxCode: string; details: string | null }>();
  if (freshOut.length) {
    const linked = await prisma.bankLine.findMany({ where: { direction: "out", status: "matched" }, select: { invoiceId: true, expenseId: true } });
    const usedInv = new Set(linked.map(l => l.invoiceId).filter(Boolean)), usedExp = new Set(linked.map(l => l.expenseId).filter(Boolean));
    const since = new Date(Date.now() - 90 * 86400000);
    const dates = freshOut.map(l => l.date.getTime());
    const lo = new Date(Math.min(...dates) - 14 * 86400000), hi = new Date(Math.max(...dates) + 14 * 86400000);
    const [inv, ex, rs] = await Promise.all([
      prisma.companyInvoice.findMany({
        where: { type: "purchase", kind: "invoice", status: { not: "void" }, OR: [{ status: { not: "paid" } }, { updatedAt: { gte: since } }] },
        select: { id: true, reference: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, supplier: { select: { name: true } } }, take: 3000,
      }),
      prisma.productionExpense.findMany({ where: { status: { not: "rejected" }, OR: [{ date: { gte: lo, lte: hi } }, { date: null, createdAt: { gte: lo, lte: hi } }] }, select: { id: true, description: true, supplier: true, netAmount: true, vatAmount: true, date: true, createdAt: true, status: true }, take: 2000 }),
      prisma.bankPayeeRule.findMany(),
    ]);
    bills = inv.filter(i => !usedInv.has(i.id)).map(i => { const gross = r2(i.netAmount + i.vatAmount); return { id: i.id, ref: i.reference || i.number || `#${i.id}`, party: i.supplier?.name || i.party, left: r2(gross - i.paidAmount), gross, paid: gross - i.paidAmount < 0.005 }; });
    exps = ex.filter(e => !usedExp.has(e.id)).map(e => ({ id: e.id, label: `${e.supplier ? `${e.supplier}: ` : ""}${e.description}`.slice(0, 80), gross: r2(e.netAmount + e.vatAmount), date: e.date ?? e.createdAt, supplier: e.supplier, paid: e.status === "paid" }));
    for (const r of rs) rules.set(r.payee, { nominalCode: r.nominalCode, taxCode: r.taxCode, details: r.details });
  }
  return NextResponse.json({
    status: { ...status, admin: who.admin, viewOnly: who.viewOnly },
    entities: entities.filter(e => !e.bankWithId).map(e => ({ id: e.id, name: e.name })), // ones with their own bank account
    fresh: freshIn.map(l => ({ ...l, receiptFile: undefined, suggestions: l.currency === "GBP" ? suggest(l, open) : [] })),
    out: freshOut.map(l => ({ ...l, receiptFile: undefined, hasReceipt: !!(l.receiptKey || l.receiptFile), suggestions: l.currency === "GBP" ? suggestOut(l, bills, exps) : [], rule: rules.get(payeeKey(l.counterparty)) ?? null })),
    done: done.map(l => ({ ...l, hasReceipt: !!(l.receiptKey || l.receiptName) })),
  });
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { action?: string; replace?: boolean; csv?: string; entityId?: unknown };
  if (b.action === "entity") {
    // Whose bank balance the Wise balance fills in on Cash flow (13 Dec 2026)
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    const id = b.entityId === null || b.entityId === "" ? null : Number(b.entityId);
    if (id !== null && !(Number.isInteger(id) && (await prisma.entity.count({ where: { id } })))) return NextResponse.json({ error: "Choose the company" }, { status: 400 });
    await setWiseEntity(id);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "csv") {
    // A statement CSV downloaded from Wise: the fallback when the feed can't read it (13 Dec 2026)
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    if (!b.csv || b.csv.length > 5_000_000) return NextResponse.json({ error: "Choose a Wise statement CSV" }, { status: 400 });
    const lines = wiseCsvLines(parseCsv(b.csv.replace(/^\uFEFF/, "")));
    if ("error" in lines) return NextResponse.json({ error: lines.error }, { status: 400 });
    const keep = lines.filter(l => l.currency === "GBP" || l.currency === "EUR"); // money in and out
    const { added, skipped } = await addCsvLines(keep); // rows the feed already read are skipped (round 5 audit)
    const auto = added ? await autoReconcile() : { matched: 0, coded: 0 };
    return NextResponse.json({ found: keep.length, added, alreadyIn: skipped, ...auto });
  }
  if (b.action === "key") {
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    if (!who.admin) return NextResponse.json({ error: "Only an admin can make the Wise key" }, { status: 403 });
    return NextResponse.json({ publicKey: await makeWiseKey(!!b.replace) });
  }
  if (b.action === "check") {
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    const r = await checkWise();
    return NextResponse.json(r, { status: "error" in r ? 502 : 200 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
