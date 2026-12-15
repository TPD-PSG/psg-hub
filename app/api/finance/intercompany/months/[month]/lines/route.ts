// A one-off line on an inter-company month (stage 2, 11 Dec 2026). POST { from, name, amount, vatRate,
// note, salesNominal?, purchaseNominal? }; the note is required. Finance editors, drafts only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { addOneOff, personName } from "@/lib/intercompanyMonths";
import { readPartner } from "@/lib/intercompanyCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const { month } = await params;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = await addOneOff(month, b, await personName(who.userId), readPartner(b.partner));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: "status" in r ? r.status : 400 });
  return NextResponse.json(r.line, { status: 201 });
}
