// What the invoice or credit note PDF prints (6 Dec 2026). The PDF itself is drawn in the browser.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { invoiceForPdf } from "@/lib/salesInvoices";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const d = await invoiceForPdf(Number((await params).id));
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(d);
}
