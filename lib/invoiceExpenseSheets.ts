// The crew expenses sheets that go with sales invoices when they're emailed (12 Dec 2026, Toby): the
// client's breakdown of the Crew expenses line. For an invoice made from a crew job flagged ready to
// invoice, the job's approved claims; for a crew expenses recharge invoice, the claims on it. The
// browser draws each sheet (one per job number) and attaches it with the invoice.
import { prisma } from "@/lib/prisma";
import { EXPENSE_INCLUDE, expenseView, groupByProject } from "@/lib/crewExpenseStaff";
import { expenseRates } from "@/lib/crewExpenses";

export async function expenseSheetsFor(invoiceIds: number[]) {
  if (!invoiceIds.length) return { rechargePct: 0, sheets: [] };
  const flags = await prisma.financeFlag.findMany({ where: { salesInvoiceId: { in: invoiceIds }, kind: "invoice", hireId: { not: null } }, select: { hireId: true } });
  const hires = flags.map(f => f.hireId!).filter(Boolean);
  const OR: object[] = [{ salesInvoiceId: { in: invoiceIds } }];
  if (hires.length) OR.push({ hireId: { in: hires } }, { offer: { job: { hireId: { in: hires } } } }, { pick: { plan: { hireId: { in: hires } } } }, { hireCost: { hireId: { in: hires } } });
  const rows = await prisma.crewExpense.findMany({ where: { status: "approved", OR }, include: EXPENSE_INCLUDE, orderBy: [{ date: "asc" }, { id: "asc" }] });
  const { rechargePct } = await expenseRates();
  const sheets = groupByProject(rows.map(expenseView), rechargePct)
    .map(g => ({ project: g.project, for: g.for, items: g.items }))
    .filter(g => g.items.length);
  return { rechargePct, sheets };
}

/** The sheets the browser drew, checked: PDFs only, named "STAFF EXPENSES …", up to 10, 6 MB each. */
export function sheetAttachments(raw: unknown): { name: string; contentType: string; base64: string }[] | { error: string } {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 10) return { error: "Too many expenses sheets" };
  const out = [];
  for (const x of raw as Record<string, unknown>[]) {
    const name = typeof x?.name === "string" ? x.name.replace(/[\\/:*?"<>|]/g, "-").slice(0, 150) : "";
    const b64 = typeof x?.pdf === "string" ? x.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
    const bytes = b64 ? Buffer.from(b64, "base64") : null;
    if (!/^STAFF EXPENSES .*\.pdf$/i.test(name) || !bytes || bytes.length < 100 || bytes.length > 6 * 1024 * 1024 || bytes.subarray(0, 5).toString() !== "%PDF-") return { error: "An expenses sheet didn't come through: try again" };
    out.push({ name, contentType: "application/pdf", base64: bytes.toString("base64") });
  }
  return out;
}
