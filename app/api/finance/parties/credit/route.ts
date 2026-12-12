// Finance (12 Dec 2026): a client's credit terms for crew jobs. "advance" = they pay the fees
// before the job; "account" = invoiced after it. PATCH { id, creditTerms }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";

export async function PATCH(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (b.creditTerms !== "advance" && b.creditTerms !== "account") return NextResponse.json({ error: "On account or pay before the job" }, { status: 400 });
  const r = await prisma.client.updateMany({ where: { id: Number(b.id) || 0 }, data: { creditTerms: b.creditTerms } });
  if (!r.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true, creditTerms: b.creditTerms });
}
