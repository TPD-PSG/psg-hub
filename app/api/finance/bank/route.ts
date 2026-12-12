// The Wise bank feed (13 Dec 2026). GET: whether it's on, and money in (new first) with suggested
// invoices. POST { action: "check" }: read Wise now (Finance). POST { action: "key", replace? }: make the
// Hub's signing key and show its public half to add in Wise (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { addBankLines, checkWise, makeWiseKey, wiseStatus } from "@/lib/wiseFeed";
import { suggest, wiseCsvLines, type OpenInv } from "@/lib/wiseCore";
import { parseCsv } from "@/lib/teamtrackImportCore";

export const dynamic = "force-dynamic";
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const [status, fresh, done] = await Promise.all([
    wiseStatus(),
    prisma.bankLine.findMany({ where: { status: "new" }, orderBy: { date: "desc" }, take: 300 }),
    prisma.bankLine.findMany({ where: { status: { not: "new" } }, orderBy: { doneAt: "desc" }, take: 50, include: { invoice: { select: { id: true, number: true, party: true } } } }),
  ]);
  const open: OpenInv[] = fresh.length ? (await prisma.companyInvoice.findMany({
    where: { type: "sales", kind: "invoice", number: { not: null }, status: { notIn: ["void", "paid", "draft"] } },
    select: { id: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, client: { select: { name: true, accountRef: true } } }, take: 3000,
  })).map(i => ({ id: i.id, number: i.number!, party: i.party, left: r2(i.netAmount + i.vatAmount - i.paidAmount), clientName: i.client?.name ?? null, accountRef: i.client?.accountRef ?? null })).filter(i => i.left > 0) : [];
  return NextResponse.json({
    status: { ...status, admin: who.admin, viewOnly: who.viewOnly },
    fresh: fresh.map(l => ({ ...l, suggestions: l.currency === "GBP" ? suggest(l, open) : [] })),
    done,
  });
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { action?: string; replace?: boolean; csv?: string };
  if (b.action === "csv") {
    // A statement CSV downloaded from Wise: the fallback when the feed can't read it (13 Dec 2026)
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    if (!b.csv || b.csv.length > 5_000_000) return NextResponse.json({ error: "Choose a Wise statement CSV" }, { status: 400 });
    const lines = wiseCsvLines(parseCsv(b.csv.replace(/^\uFEFF/, "")));
    if ("error" in lines) return NextResponse.json({ error: lines.error }, { status: 400 });
    const keep = lines.filter(l => l.currency === "GBP" || l.currency === "EUR");
    return NextResponse.json({ found: keep.length, added: await addBankLines(keep) });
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
