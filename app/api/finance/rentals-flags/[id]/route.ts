// Finance ticks a flag off (or opens it again), with the Sage reference and a note.
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { myCompanyLimit, inScope } from "@/lib/companyScope";
import { FLAG_OUT } from "@/lib/financeFlags";
import { draftInvoiceForFlag, dropFlagDraft } from "@/lib/flagInvoices";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const fin = await requireFinanceEditor(); // Finance only, checked here as well as at the door (6 Dec 2026)
  if ("error" in fin) return fin.error;
  const session = await auth();
  const userId = Number((session?.user as { id?: string } | undefined)?.id);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const f = await prisma.financeFlag.findUnique({ where: { id: Number((await params).id) || 0 } });
  if (!f || !inScope(await myCompanyLimit(), f.entityId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  const txt = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  if ("reference" in b) data.reference = txt(b.reference, 100);
  if ("notes" in b) data.notes = txt(b.notes, 1000);
  // Flagged before drafts were made (12 Dec 2026): make its draft sales invoice now
  if (b.draft === true) {
    if (f.status !== "open" || (f.kind !== "invoice" && f.kind !== "fees")) return NextResponse.json({ error: "Only a hire or job still to invoice gets a draft" }, { status: 400 });
    await draftInvoiceForFlag(f.id, userId);
    return NextResponse.json(await prisma.financeFlag.findUnique({ where: { id: f.id }, include: FLAG_OUT }));
  }
  if ("status" in b) {
    if (b.status !== "open" && b.status !== "done") return NextResponse.json({ error: "Open or done" }, { status: 400 });
    if (b.status !== f.status) Object.assign(data, b.status === "done" ? { status: "done", doneAt: new Date(), doneById: userId } : { status: "open", doneAt: null, doneById: null });
  }
  // A crew job's fees before the job (12 Dec 2026): Finance mark them paid (or not) once invoiced
  if ("paid" in b) {
    if (f.kind !== "fees") return NextResponse.json({ error: "Only fees invoiced before a job are marked paid here" }, { status: 400 });
    if (b.paid === true && (data.status ?? f.status) !== "done") return NextResponse.json({ error: "Mark it invoiced first" }, { status: 400 });
    data.paidAt = b.paid === true ? f.paidAt ?? new Date() : null;
  }
  if (data.status === "open") data.paidAt = null;
  // Its draft sales invoice (12 Dec 2026): invoiced some other way (Sage) → the unused draft goes;
  // opened again → a fresh draft. One that's been given a number stays as it is.
  if (data.status === "done" && f.salesInvoiceId) { await dropFlagDraft(f.salesInvoiceId); }
  await prisma.financeFlag.update({ where: { id: f.id }, data });
  if (data.status === "open") await draftInvoiceForFlag(f.id, userId).catch(() => null);
  return NextResponse.json(await prisma.financeFlag.findUnique({ where: { id: f.id }, include: FLAG_OUT }));
}
