// One Sage 50 export batch (6 Dec 2026). GET: its file again (?file=customers or suppliers: its new-account
// records, 13 Dec 2026). DELETE: put it back (Sage's import
// failed), so its invoices and payments go in the next export. Only the latest batch.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { undoExport } from "@/lib/sageExport";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (params: Ctx["params"]) => { const n = Number((await params).id); return Number.isInteger(n) && n > 0 ? n : 0; };

export async function GET(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const exp = await prisma.sageExport.findUnique({ where: { id: await idOf(params) }, select: { id: true, createdAt: true, csv: true, book: true, customersCsv: true, suppliersCsv: true } });
  if (!exp) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const file = req.nextUrl.searchParams.get("file");
  const body = file === "customers" ? exp.customersCsv : file === "suppliers" ? exp.suppliersCsv : exp.csv;
  if (body == null) return NextResponse.json({ error: "There are no new accounts of that kind in this export" }, { status: 404 });
  const what = file === "customers" ? "new customers" : file === "suppliers" ? "new suppliers" : "import";
  const name = `${exp.book === "tws" ? "TWS " : ""}Sage 50 ${what} ${exp.id} ${exp.createdAt.toISOString().slice(0, 10)}.csv`;
  return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const r = await undoExport(await idOf(params), who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
