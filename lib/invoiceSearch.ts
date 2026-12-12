// Finance invoice lists (6 Dec 2026): the search and filters, shared by the list itself and its
// spreadsheet download so both always match. Params: type=sales|purchase, q, status (overdue |
// unpaid | part | credit | approval | void | a status), entityId, partyId (a client/supplier id, or "none"),
// from, to (issue date), sort=newest|due|biggest.
import type { Prisma } from "@prisma/client";
import { toDate } from "@/lib/parse";

export function invoiceSearch(p: URLSearchParams, limit: number[] | null = null) {
  const type = p.get("type") === "purchase" ? "purchase" : "sales";
  const now = new Date();
  const and: Prisma.CompanyInvoiceWhereInput[] = [{ type }];
  // Company limits (13 Dec 2026): only the companies the person can see
  if (limit !== null) and.push({ entityId: { in: limit } });

  const q = (p.get("q") ?? "").trim().slice(0, 100);
  if (q) {
    const or: Prisma.CompanyInvoiceWhereInput[] = ["party", "number", "reference", "description", "production", "notes"].map(f => ({ [f]: { contains: q } }));
    or.push(type === "sales" ? { client: { name: { contains: q } } } : { supplier: { name: { contains: q } } });
    const n = Number(q.replace(/[£,\s]/g, ""));
    if (q.replace(/[£,\s]/g, "") !== "" && Number.isFinite(n)) or.push({ netAmount: n }, { vatAmount: n });
    and.push({ OR: or });
  }
  const status = p.get("status");
  if (status === "overdue") and.push({ kind: "invoice", OR: [{ status: "overdue" }, { status: { not: "paid" }, dueDate: { lt: now } }] });
  else if (status === "unpaid") and.push({ kind: "invoice", status: { not: "paid" } });
  else if (status === "part") and.push({ kind: "invoice", status: { not: "paid" }, paidAmount: { gt: 0 } });
  else if (status === "credit") and.push({ kind: "credit" });
  else if (status === "approval") and.push({ type: "purchase", approval: { in: ["waiting", "queried"] } });
  else if (status === "void") and.push({ status: "void" });
  else if (status && status !== "all") and.push({ status });
  // Voided ones only show when asked for (6 Dec 2026): never in the lists or the totals otherwise
  if (status !== "void") and.push({ status: { not: "void" } });
  const entityId = Number(p.get("entityId"));
  if (Number.isInteger(entityId) && entityId > 0) and.push({ entityId });
  const partyId = p.get("partyId");
  const key = type === "sales" ? "clientId" : "supplierId";
  if (partyId === "none") and.push({ [key]: null });
  else if (partyId && Number.isInteger(Number(partyId))) and.push({ [key]: Number(partyId) });
  const from = toDate(p.get("from")), to = toDate(p.get("to"));
  if (from) and.push({ issueDate: { gte: from } });
  if (to) { const end = new Date(to); end.setUTCDate(end.getUTCDate() + 1); and.push({ issueDate: { lt: end } }); }

  const sort = p.get("sort");
  const orderBy: Prisma.CompanyInvoiceOrderByWithRelationInput[] =
    sort === "due" ? [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "desc" }]
    : sort === "biggest" ? [{ netAmount: "desc" }, { id: "desc" }]
    : [{ issueDate: { sort: "desc", nulls: "first" } }, { id: "desc" }];
  return { type, and, where: { AND: and } as Prisma.CompanyInvoiceWhereInput, orderBy };
}

/** Ticked invoices, as "1,2,3" in ?ids=. Up to 1,000. */
export function idsParam(v: string | null): number[] {
  if (!v) return [];
  return [...new Set(v.split(",").map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 1000);
}
