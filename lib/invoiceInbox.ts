// Emailed invoices (5 Dec 2026): the rules, free of the database and Graph so tests can check them.
//   Three mailboxes: finance@ (company overheads), project.invoices@ (show budgets) and
//   workshop.invoices@ (TWS purchase orders and their jobs). Each is switched on by setting its
//   address in Railway's Variables; none set = the import does nothing.
import { sameSupplier } from "./invoiceMatchCore.ts";

export type MailboxKey = "finance" | "project" | "workshop";
export type FileAs = "overhead" | "budget" | "po" | "job";
export const MAILBOXES: { key: MailboxKey; env: string; label: string; fileAs: FileAs }[] = [
  { key: "finance", env: "FINANCE_INVOICES_MAILBOX", label: "Overheads (finance@)", fileAs: "overhead" },
  { key: "project", env: "PROJECT_INVOICES_MAILBOX", label: "Projects (project.invoices@)", fileAs: "budget" },
  { key: "workshop", env: "WORKSHOP_INVOICES_MAILBOX", label: "Workshop (workshop.invoices@)", fileAs: "po" },
];
export const FILE_AS_LABEL: Record<FileAs, string> = { overhead: "Company overhead", budget: "Show budget", po: "Workshop PO", job: "Job costs" };
export const isMailbox = (s: unknown): s is MailboxKey => MAILBOXES.some(m => m.key === s);
export const isFileAs = (s: unknown): s is FileAs => typeof s === "string" && s in FILE_AS_LABEL;
export const defaultFileAs = (m: string): FileAs => MAILBOXES.find(x => x.key === m)?.fileAs ?? "overhead";

/** The mailboxes switched on (an address set for each), from the environment given. */
export function mailboxesOn(env: Record<string, string | undefined>) {
  return MAILBOXES.flatMap(m => {
    const a = (env[m.env] ?? "").trim();
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a) ? [{ ...m, address: a }] : [];
  });
}

export const INVOICE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];
/** Is this attachment an invoice to read? PDFs, and photos that aren't a logo or signature in the email. */
export function isInvoiceAttachment(a: { name?: string | null; contentType?: string | null; size?: number | null; isInline?: boolean | null }) {
  const name = (a.name ?? "").toLowerCase();
  const type = (a.contentType ?? "").toLowerCase().split(";")[0].trim();
  const pdf = type === "application/pdf" || (type === "application/octet-stream" && name.endsWith(".pdf"));
  if (pdf) return (a.size ?? 0) <= 20 * 1024 * 1024;
  if (!INVOICE_TYPES.includes(type)) return false;
  // Photos: not the little pictures in an email signature, and only if big enough to be a page
  return !a.isInline && (a.size ?? 0) >= 40 * 1024 && (a.size ?? 0) <= 20 * 1024 * 1024;
}
export const mimeOf = (a: { name?: string | null; contentType?: string | null }) => {
  const t = (a.contentType ?? "").toLowerCase().split(";")[0].trim();
  return t === "application/octet-stream" && (a.name ?? "").toLowerCase().endsWith(".pdf") ? "application/pdf" : t;
};

/** "PO-2026-412", "po 2026/412", "PO2026-0412" → "PO-2026-412" (our numbers); anything else as typed. */
export function normPo(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = s.match(/P\.?\s*O\.?\s*[-_#:/ ]*\s*(20\d\d)\s*[-_/ ]\s*0*(\d{1,6})/i) ?? s.match(/\bPO[-_ ]?(20\d\d)[-_ ]?0*(\d{1,6})\b/i);
  if (m) return `PO-${m[1]}-${m[2].padStart(3, "0")}`;
  const t = s.trim();
  return t ? t.toUpperCase() : null;
}

export type PoOption = { id: number; number: string; supplier: string | null; status: string; jobId: number | null; jobLabel: string | null; total: number; invoiced: number };
export type PoPick = PoOption & { why: string };
/** Purchase orders the invoice could be for: its PO number first, then the same supplier's open POs,
 *  closest in value first. Cancelled POs are never offered. */
export function rankPos(inv: { poNumber?: string | null; supplier?: string | null; net?: number | null }, pos: PoOption[], limit = 5): PoPick[] {
  const want = normPo(inv.poNumber);
  const live = pos.filter(p => p.status !== "cancelled");
  const exact = want ? live.filter(p => p.number.toUpperCase() === want) : [];
  const same = live.filter(p => !exact.includes(p) && sameSupplier(inv.supplier, p.supplier));
  const net = inv.net ?? null;
  same.sort((a, b) => (net == null ? 0 : Math.abs(a.total - a.invoiced - net) - Math.abs(b.total - b.invoiced - net)) || b.id - a.id);
  return [
    ...exact.map(p => ({ ...p, why: "PO number on the invoice" })),
    ...same.map(p => ({ ...p, why: net != null && Math.abs(p.total - p.invoiced - net) < 0.01 ? "Same supplier and the same amount" : "Same supplier" })),
  ].slice(0, limit);
}

/** Net from what's known: net, else gross − VAT, else gross. */
export function netOf(i: { net?: number | null; vat?: number | null; gross?: number | null }) {
  if (i.net != null) return i.net;
  if (i.gross != null) return Math.round((i.gross - (i.vat ?? 0)) * 100) / 100;
  return null;
}
