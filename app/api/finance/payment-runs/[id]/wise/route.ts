// The Wise batch file for a payment run (6 Dec 2026): Wise's "Send to bank accounts" CSV, one
// payment per invoice with the supplier's invoice number as its reference (11 Dec 2026), ready to upload in Wise Business › Batch payments. Every supplier on the
// run needs bank details first; if any are missing, it says who instead of making a part file.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { prisma } from "@/lib/prisma";
import { loadRun } from "@/lib/paymentRuns";
import { sendDueNow } from "@/lib/remittanceSend";
import { banksFor, logBankLook } from "@/lib/supplierBank";
import { saveFile } from "@/lib/storage";
import { buildWiseCsv, normSortCode, wisePayments, type ReceiverType } from "@/lib/wiseCsv";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // 13 Dec 2026: full Finance only, an approved run that isn't paid yet, and only bank details that
  // have been checked by phone since they were last changed
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const run = Number.isInteger(id) && id > 0 ? await loadRun(id) : null;
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (run.status !== "draft") return NextResponse.json({ error: "This run has been paid, so there's no Wise file to make: paying it again would pay everyone twice" }, { status: 409 });
  if (!run.approvedAt) return NextResponse.json({ error: "Approve the run first" }, { status: 409 });
  if (run.holds.length) return NextResponse.json({ error: `Check the bank details for ${run.holds.join(", ")} first (ring them on a number you already had). They're new or changed and nobody has ticked them as checked yet.`, holds: run.holds }, { status: 409 });
  const banks = await banksFor(run.groups.map(g => g.supplierId).filter((x): x is number => !!x), true);
  const missing = run.groups.filter(g => !g.supplierId || !banks.get(g.supplierId)).map(g => g.party);
  if (missing.length) return NextResponse.json({ error: `Add bank details for ${missing.join(", ")} first`, missing }, { status: 400 });
  const rows = run.groups.filter(g => g.total > 0).flatMap(g => {
    const b = banks.get(g.supplierId!)!;
    return wisePayments(g.lines, run.code).map(p => ({
      name: b.accountName, reference: p.reference, receiverType: b.receiverType as ReceiverType,
      amount: p.amount, sortCode: normSortCode(b.sortCode)!, accountNumber: b.accountNumber,
    }));
  });
  const csv = buildWiseCsv(rows);
  await logBankLook([...banks.keys()], who.userId, "exported", `Wise file for run ${run.code}${run.wiseAt ? " (made again)" : ""}`);
  await prisma.paymentRun.update({ where: { id: run.id }, data: { wiseAt: new Date(), wiseById: who.userId } });
  if (!run.remitHeldAt) sendDueNow(); // on or after the pay day: paid and remittances straight away
  const name = `Wise payment run ${run.code} ${new Date(run.payOn).toISOString().slice(0, 10)}.csv`;
  // Keep a copy of each Wise file made (Toby, 18 Dec 2026)
  try {
    const saved = await saveFile("wise-files", name, Buffer.from(csv, "utf8"), "text/csv");
    await prisma.wiseFileCopy.create({ data: { runId: run.id, fileName: name, fileKey: saved.key, fileData: saved.base64, payments: rows.length, total: Math.round(rows.reduce((t, r) => t + r.amount, 0) * 100) / 100, madeById: who.userId } });
  } catch (e) { console.error("[wise] copy not kept", e instanceof Error ? e.message : e); }
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
