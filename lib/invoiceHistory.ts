// Every change to an invoice (6 Dec 2026): who, when, what happened and, for edits, each field
// before and after. Written alongside the change; a failure to write it never stops the change.
import { prisma } from "@/lib/prisma";

export type Change = { field: string; from: string | null; to: string | null };

/** The fields people see, in words, and how to show their values. */
const FIELDS: Record<string, string> = {
  type: "Sales or purchase", reference: "Reference", description: "Description", party: "Who it's with",
  production: "Production", netAmount: "Net", vatAmount: "VAT", issueDate: "Invoice date", dueDate: "Due date",
  status: "Status", notes: "Notes", entityId: "Company", clientId: "Client", supplierId: "Supplier",
};

const show = (v: unknown): string | null => {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return String(v).slice(0, 300);
};

/** What changed between two copies of an invoice, for the fields people care about. */
export function diffInvoice(before: Record<string, unknown>, after: Record<string, unknown>): Change[] {
  const out: Change[] = [];
  for (const k of Object.keys(FIELDS)) {
    if (!(k in after)) continue;
    const a = show(before[k]), b = show(after[k]);
    if (a !== b) out.push({ field: FIELDS[k], from: a, to: b });
  }
  return out;
}

/** Note something that happened to an invoice (or several). */
export async function logInvoice(
  invoiceId: number | number[], action: string, byId: number | null | undefined,
  opts: { detail?: string | null; changes?: Change[] } = {},
) {
  const ids = (Array.isArray(invoiceId) ? invoiceId : [invoiceId]).filter(n => Number.isInteger(n) && n > 0);
  if (!ids.length) return;
  const changes = opts.changes?.length ? JSON.stringify(opts.changes) : null;
  try {
    await prisma.invoiceHistory.createMany({
      data: ids.map(id => ({ invoiceId: id, action, byId: byId || null, detail: opts.detail?.slice(0, 500) ?? null, changes })),
    });
  } catch (e) {
    console.error("Couldn't note invoice history", e);
  }
}

/** An invoice's history, newest first, for the detail panel. */
export async function invoiceHistory(invoiceId: number) {
  const rows = await prisma.invoiceHistory.findMany({
    where: { invoiceId }, orderBy: [{ at: "desc" }, { id: "desc" }], take: 300,
    select: { id: true, action: true, detail: true, changes: true, at: true, by: { select: { name: true } } },
  });
  return rows.map(r => ({ ...r, changes: r.changes ? (JSON.parse(r.changes) as Change[]) : [] }));
}
