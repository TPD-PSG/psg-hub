// Bills from a Sage CSV onto an inter-company month (stage 3, 11 Dec 2026), for bills that only went into
// Sage. POST { text } (the CSV's contents): rows matched to bill rules by supplier; says what went on,
// what was there already and what matched no rule. Finance editors, draft months only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { personName } from "@/lib/intercompanyMonths";
import { uploadSage } from "@/lib/intercompanyFeeds";
import { readPartner } from "@/lib/intercompanyCore";

const MAX = 2_000_000;

export async function POST(req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const { month } = await params;
  const b = await req.json().catch(() => ({})) as { text?: unknown; partner?: unknown };
  if (typeof b.text !== "string" || !b.text.trim()) return NextResponse.json({ error: "Pick the CSV file exported from Sage" }, { status: 400 });
  if (b.text.length > MAX) return NextResponse.json({ error: "That file is too big: export just this month's bills" }, { status: 400 });
  const r = await uploadSage(month, b.text, await personName(who.userId), readPartner(b.partner));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
