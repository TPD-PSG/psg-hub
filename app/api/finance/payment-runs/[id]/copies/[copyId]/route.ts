// A kept copy (18 Dec 2026, Toby): ?kind=remittance gives the remittance PDF exactly as the supplier got it
// (Finance staff); ?kind=wise gives a Wise file as it was made (Finance editors only: it has full bank
// account numbers, so each download is logged on the suppliers' bank details like the file itself).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadFile } from "@/lib/storage";
import { logBankLook } from "@/lib/supplierBank";

type Ctx = { params: Promise<{ id: string; copyId: string }> };
const safe = (s: string) => s.replace(/[^\w .()-]/g, "").slice(0, 150) || "file";

export async function GET(req: NextRequest, { params }: Ctx) {
  const p = await params;
  const runId = Number(p.id), copyId = Number(p.copyId);
  if (!Number.isInteger(runId) || !Number.isInteger(copyId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (req.nextUrl.searchParams.get("kind") === "wise") {
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    const c = await prisma.wiseFileCopy.findFirst({ where: { id: copyId, runId } });
    const buf = c ? await loadFile(c.fileKey, c.fileData).catch(() => null) : null;
    if (!c || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const run = await prisma.paymentRun.findUnique({ where: { id: runId }, select: { code: true, items: { select: { invoice: { select: { supplierId: true } } } } } });
    const sups = [...new Set((run?.items ?? []).map(i => i.invoice.supplierId).filter((x): x is number => !!x))];
    await logBankLook(sups, who.userId, "exported", `Copy of the Wise file for run ${run?.code ?? runId} (made ${c.madeAt.toISOString().slice(0, 16).replace("T", " ")})`);
    return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${safe(c.fileName)}"`, "Cache-Control": "no-store" } });
  }
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const c = await prisma.remittanceCopy.findFirst({ where: { id: copyId, runId } });
  const buf = c ? await loadFile(c.fileKey, c.fileData).catch(() => null) : null;
  if (!c || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${safe(c.fileName)}"`, "Cache-Control": "no-store" } });
}
