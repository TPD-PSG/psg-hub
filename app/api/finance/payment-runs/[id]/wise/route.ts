// The Wise batch file for a payment run (6 Dec 2026): Wise's "Send to bank accounts" CSV, one
// payment per invoice with the supplier's invoice number as its reference (11 Dec 2026), ready to upload in Wise Business › Batch payments. Every supplier on the
// run needs bank details first; if any are missing, it says who instead of making a part file.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadRun } from "@/lib/paymentRuns";
import { banksFor, logBankLook } from "@/lib/supplierBank";
import { buildWiseCsv, normSortCode, wisePayments, type ReceiverType } from "@/lib/wiseCsv";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const run = Number.isInteger(id) && id > 0 ? await loadRun(id) : null;
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const banks = await banksFor(run.groups.map(g => g.supplierId).filter((x): x is number => !!x), true);
  const missing = run.groups.filter(g => !g.supplierId || !banks.get(g.supplierId)).map(g => g.party);
  if (missing.length) return NextResponse.json({ error: `Add bank details for ${missing.join(", ")} first`, missing }, { status: 400 });
  const csv = buildWiseCsv(run.groups.filter(g => g.total > 0).flatMap(g => {
    const b = banks.get(g.supplierId!)!;
    return wisePayments(g.lines, run.number).map(p => ({
      name: b.accountName, reference: p.reference, receiverType: b.receiverType as ReceiverType,
      amount: p.amount, sortCode: normSortCode(b.sortCode)!, accountNumber: b.accountNumber,
    }));
  }));
  await logBankLook([...banks.keys()], who.userId, "exported", `Wise file for run ${run.number}`);
  const name = `Wise payment run ${run.number} ${new Date(run.payOn).toISOString().slice(0, 10)}.csv`;
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
