// Company limits across Finance (Toby, 13 Dec 2026, round 5 audit): someone limited to some of the
// group's companies only sees and changes those companies' invoices, payment runs, POs and money owed.
// Group-wide pages (the bank, VAT, Sage, cash flow, closed books, our bank details…) are for people
// who see every company. Admins are never limited.
import { prisma } from "@/lib/prisma";
import { parsePerms, canAccess } from "@/lib/permissions";

/** The companies a signed-in Finance user is limited to, from their saved permissions; null = all. */
export function limitFromPerms(role: string | undefined, permissions: string | null | undefined): number[] | null {
  if (role === "admin") return null;
  const p = parsePerms(permissions ?? null);
  const ids = p.entityIds ?? p.spaceEntityIds;
  return Array.isArray(ids) ? ids.map(Number) : null;
}

/** Pages that cover every company at once. */
export const GROUP_WIDE_FINANCE = [
  "/api/finance/bank", "/api/finance/sage", "/api/finance/vat", "/api/finance/cash-flow", "/api/finance/closed-books",
  "/api/finance/invoice-settings", "/api/finance/nominal-codes", "/api/finance/summary",
  "/api/finance/parties", "/api/finance/supplier-statements", "/api/finance/self-bills", "/api/finance/suppliers",
  "/api/emailed-invoices", "/api/invoice-import", "/api/invoices/bulk", "/api/invoices/send-together",
];

const under = (path: string, p: string) => path === p || path.startsWith(p + "/");

/**
 * The door's check for a limited Finance user: a group-wide page, or one invoice or payment run of a
 * company they can't see, is refused. Returns the message, or null to carry on.
 */
export async function financeScopeDenied(pathname: string, user: { role?: string; permissions?: string | null }): Promise<string | null> {
  if (user.role !== "member") return null;
  const limit = limitFromPerms(user.role, user.permissions);
  if (limit === null || !canAccess(parsePerms(user.permissions ?? null), "finance", "member")) return null;
  if (GROUP_WIDE_FINANCE.some(p => under(pathname, p))) return "That covers every company, and your login is limited to some of them: ask an admin";
  const inv = /^\/api\/invoices\/(\d+)(\/|$)/.exec(pathname);
  if (inv) {
    const r = await prisma.companyInvoice.findUnique({ where: { id: Number(inv[1]) }, select: { entityId: true } });
    if (r && (r.entityId == null || !limit.includes(r.entityId))) return "That's another company's invoice";
  }
  const run = /^\/api\/finance\/payment-runs\/(\d+)(\/|$)/.exec(pathname);
  if (run) {
    const r = await prisma.paymentRun.findUnique({ where: { id: Number(run[1]) }, select: { entityId: true } });
    if (r && (r.entityId == null || !limit.includes(r.entityId))) return "That's another company's payment run";
  }
  return null;
}

/** A list's company filter: null = all; otherwise only those companies (records with none are hidden). */
export const limitWhere = (limit: number[] | null) => (limit === null ? {} : { entityId: { in: limit } });

/** Which company a one-company view (money owed, aged debts) shows for a limited user. */
export function scopedEntity<T extends number | "none" | null>(limit: number[] | null, asked: T): { entity: T | number } | { error: string } {
  if (limit === null) return { entity: asked };
  if (typeof asked === "number") return limit.includes(asked) ? { entity: asked } : { error: "Your login can't see that company" };
  if (asked === "none") return { error: "Your login can't see records with no company" };
  if (limit.length === 1) return { entity: limit[0] };
  return { error: "Pick one of your companies" };
}
