// Sage 50 export settings (6 Dec 2026): nominal codes, department and tax codes. Finance only.
// Each Sage company has its own (13 Dec 2026): { book: "tws" } for TWS's.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { goodNominal, goodTaxCode, type SageSettings } from "@/lib/sageCore";
import { saveSageSettings, sageSettings } from "@/lib/sageExport";
import { readBook } from "@/lib/nominalCore";

export async function PUT(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const book = readBook(b.book);
  const cur = await sageSettings(book);
  const next = { ...cur } as SageSettings;
  for (const k of ["salesNominal", "purchaseNominal", "bankNominal", "badDebtNominal"] as const) {
    if (b[k] === undefined) continue;
    const v = String(b[k]).trim();
    if (!goodNominal(v)) return NextResponse.json({ error: "Nominal codes are 4 to 8 numbers, like 4000" }, { status: 400 });
    next[k] = v;
  }
  for (const k of ["standardTax", "zeroTax", "noVatTax"] as const) {
    if (b[k] === undefined) continue;
    const v = String(b[k]).trim().toUpperCase();
    if (!goodTaxCode(v)) return NextResponse.json({ error: "Tax codes look like T1, T0 or T9" }, { status: 400 });
    next[k] = v;
  }
  if (b.department !== undefined) {
    const v = String(b.department).trim();
    if (!/^\d{1,3}$/.test(v)) return NextResponse.json({ error: "The department is a number, usually 0" }, { status: 400 });
    next.department = v;
  }
  await saveSageSettings(next, book);
  return NextResponse.json(next);
}
