// Finance (6 Dec 2026): the clients (sales) or suppliers (purchase) an invoice can be with, for the
// picker, and the typed names on invoices that aren't linked to one yet ("Names to link").
// GET ?type=sales|purchase
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { normName } from "@/lib/invoiceParties";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const type = req.nextUrl.searchParams.get("type") === "purchase" ? "purchase" : "sales";
  const parties = type === "sales"
    ? (await prisma.client.findMany({ select: { id: true, name: true, billingName: true, billingEmail: true, paymentTermsDays: true }, orderBy: { name: "asc" } }))
      .map(c => ({ id: c.id, name: c.name, also: c.billingName && c.billingName !== c.name ? c.billingName : null, email: c.billingEmail, termsDays: c.paymentTermsDays }))
    : (await prisma.supplier.findMany({ select: { id: true, name: true, email: true, paymentTermsDays: true }, orderBy: { name: "asc" } }))
      .map(s => ({ id: s.id, name: s.name, also: null, email: s.email, termsDays: s.paymentTermsDays }));

  // Unlinked names, grouped ignoring case and spaces, biggest first
  const loose = await prisma.companyInvoice.findMany({
    where: type === "sales" ? { type, clientId: null } : { type, supplierId: null },
    select: { party: true, netAmount: true, vatAmount: true },
  });
  const groups = new Map<string, { party: string; count: number; total: number }>();
  for (const i of loose) {
    const k = normName(i.party);
    if (!k) continue;
    const g = groups.get(k) ?? { party: i.party.trim(), count: 0, total: 0 };
    g.count++; g.total = Math.round((g.total + i.netAmount + i.vatAmount) * 100) / 100;
    groups.set(k, g);
  }
  // A suggestion: a record whose name contains the typed name or the other way round
  const unlinked = [...groups.values()].sort((a, b) => b.count - a.count || a.party.localeCompare(b.party)).map(g => {
    const n = normName(g.party);
    const sugg = parties.find(p => { const m = normName(p.name), a = normName(p.also); return (m.length > 2 && (m.includes(n) || n.includes(m))) || (a.length > 2 && (a.includes(n) || n.includes(a))); });
    return { ...g, suggestId: sugg?.id ?? null };
  });
  return NextResponse.json({ type, parties, unlinked });
}
