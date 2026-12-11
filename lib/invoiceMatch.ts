// Invoice-to-budget matching (Dec 2026), server side: who may match, the budgets they can match
// against, and the Claude call that reads the invoice. The rules themselves are in invoiceMatchCore.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { companyLimit } from "@/lib/companyScope";
import { parsePerms, hiddenSectionsFor } from "@/lib/permissions";
import { buildBudgetReport } from "@/lib/budgetReport";
import { extractJson, pdfBlock, nullable, objectSchema } from "@/lib/claude";
import { candidateText, type AiPick, type InvoiceFacts, type LineOption } from "./invoiceMatchCore.ts";

export const INVOICE_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];
export const INVOICE_MAX_BYTES = 20 * 1024 * 1024;

type Scope = { userId: number; productionIds: number[] } | { error: NextResponse };

/**
 * The shows someone can match invoices against: PSG staff with the Budget tab, on one show,
 * or on every live show they can see (Finance). Clients and freelancers never.
 */
export async function matchScope(productionId: number | null): Promise<Scope> {
  if (productionId != null) {
    const a = await requireProductionAccess(productionId, "budget");
    if ("error" in a) return a;
    if (a.role !== "admin" && a.role !== "member") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    return { userId: a.userId, productionIds: [productionId] };
  }
  const session = await auth();
  const user = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!user?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const role = user.role ?? "member";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  if (hiddenSectionsFor(role, user.permissions).has("budget")) return { error: NextResponse.json({ error: "You don't have access to budgets" }, { status: 403 }) };
  const userId = Number(user.id);
  const where: Record<string, unknown> = { archived: false, status: { not: "closed" }, budgetLines: { some: {} } };
  if (role !== "admin" && !parsePerms(user.permissions).allProductions) where.team = { some: { userId } };
  const limit = role === "admin" ? null : await companyLimit(userId);
  if (limit) where.entityId = { in: limit };
  const ps = await prisma.production.findMany({ where, select: { id: true }, orderBy: { startDate: "desc" } });
  return { userId, productionIds: ps.map(p => p.id) };
}

/** Budget lines and their spend items (not PSG's own expenses), with each line's Net Cost as the Budget tab shows it. */
export async function loadLines(productionIds: number[]): Promise<LineOption[]> {
  if (!productionIds.length) return [];
  const ps = await prisma.production.findMany({
    where: { id: { in: productionIds } },
    select: {
      id: true, name: true, venue: true, venueRef: { select: { name: true } },
      budgetLines: {
        orderBy: [{ department: "asc" }, { id: "asc" }],
        select: {
          id: true, department: true, description: true, nominalCode: true, budgeted: true,
          expenses: {
            orderBy: { id: "asc" },
            select: {
              id: true, phase: true, description: true, estimated: true, committed: true, spent: true, supplier: true, poNumber: true,
              paymentDue: true, issuedForPayment: true, vatExempt: true, notes: true, isPSGExpense: true,
              documents: { where: { type: "invoice" }, select: { invoiceNumber: true, invoiceNet: true } },
            },
          },
        },
      },
      haulageMovements: { select: { haulageCompany: true, fromLocation: true, toLocation: true, departureAt: true, cargo: true, estimatedCost: true, actualCost: true, rechargeable: true, budgetLineId: true } },
    },
  });
  const order = new Map(productionIds.map((id, i) => [id, i]));
  ps.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const out: LineOption[] = [];
  for (const p of ps) {
    const report = buildBudgetReport(
      p.budgetLines.map(l => ({ ...l, expenses: l.expenses.map(x => ({ ...x, paymentDue: x.paymentDue?.toISOString() ?? null })) })),
      p.haulageMovements.map(m => ({ ...m, departureAt: m.departureAt.toISOString() })),
      [],
    );
    const venue = p.venueRef?.name ?? p.venue;
    const productionName = venue && !p.name.includes(venue) ? `${p.name} (${venue})` : p.name;
    for (const l of p.budgetLines) {
      out.push({
        lineId: l.id, productionId: p.id, productionName,
        department: l.department, description: l.description, nominalCode: l.nominalCode,
        allocation: l.budgeted, net: report.lineById.get(l.id)?.net ?? 0,
        items: l.expenses.filter(x => !x.isPSGExpense).map(x => ({
          expenseId: x.id, description: x.description, supplier: x.supplier, poNumber: x.poNumber,
          estimated: x.estimated, committed: x.committed, spent: x.spent,
          invoiceNumbers: x.documents.map(d => d.invoiceNumber).filter((n): n is string => !!n),
          invoicedNet: x.documents.reduce((s, d) => s + (d.invoiceNet ?? 0), 0),
        })),
      });
    }
  }
  return out;
}

const factsSchema = {
  supplier: nullable("string", "Who issued the invoice"),
  invoiceNumber: nullable("string"),
  poNumber: nullable("string", "Our purchase order number, if the invoice quotes one"),
  issueDate: nullable("string", "YYYY-MM-DD"),
  dueDate: nullable("string", "YYYY-MM-DD, the payment due date"),
  net: nullable("number", "Total before VAT"),
  vat: nullable("number"),
  gross: nullable("number", "Total including VAT"),
  summary: nullable("string", "What was supplied, in under 12 words"),
  showName: nullable("string", "A show, production, event or venue the invoice names"),
};

// Freelancer invoices (11 Dec 2026): the expense lines it lists, as written
const expensesSchema = {
  type: "array",
  description: "Each line on the invoice that is an expense being passed on (train or other fares, mileage, parking, taxis, fuel, tolls, meals, accommodation and the like), not the work itself (days, hours, fees). Empty if there are none.",
  items: objectSchema({
    kind: { type: "string", enum: ["train", "mileage", "other"], description: "train for train fares; mileage for miles driven in their own vehicle; other for everything else" },
    description: { type: "string", description: "The line as the invoice describes it, e.g. 'Train Leeds to London' or 'Parking, Birmingham Rep'" },
    date: nullable("string", "YYYY-MM-DD, if the line gives one"),
    fromPlace: nullable("string", "Journeys: where from, if given"),
    toPlace: nullable("string", "Journeys: where to, if given"),
    miles: nullable("number", "Mileage: the number of miles charged on the line"),
    amount: nullable("number", "What the line charges, before VAT"),
  }),
};
const SUPPLIER_INVOICE_SYSTEM = "You read supplier invoices for Production Solutions Group (PSG). Read only what the invoice shows; use null for anything it doesn't. Never invent a figure, reference or name. If this isn't an invoice at all (a statement, remittance, quote or marketing), return null for everything.";

function docBlock(file: { base64: string; mime: string }) {
  return file.mime === "application/pdf"
    ? pdfBlock(file.base64)
    : { type: "image" as const, source: { type: "base64" as const, media_type: file.mime as "image/jpeg" | "image/png" | "image/gif" | "image/webp", data: file.base64 } };
}

/** Just read the invoice (emailed invoices, 5 Dec 2026): the cheaper model, no budget picks. With
 *  `withExpenses` (freelancer invoices, 11 Dec 2026) it also lists the expense lines, in the same read.
 *  Throws ClaudeOutputError when it can't. */
export async function readInvoiceFacts(file: { base64: string; mime: string }, opts: { withExpenses?: boolean } = {}): Promise<InvoiceFacts & { expenses?: unknown }> {
  return extractJson<InvoiceFacts & { expenses?: unknown }>({
    feature: "invoice-email",
    model: "claude-haiku-5-5",
    maxTokens: opts.withExpenses ? 4000 : 2000,
    system: SUPPLIER_INVOICE_SYSTEM,
    content: [docBlock(file), { type: "text", text: opts.withExpenses ? "Read this freelancer's invoice, and list any expense lines on it." : "Read this supplier invoice." }],
    schema: objectSchema(opts.withExpenses ? { ...factsSchema, expenses: expensesSchema } : factsSchema),
  });
}

/** Just the expense lines (for an invoice that came in before they were read). Throws ClaudeOutputError when it can't. */
export async function readInvoiceExpenses(file: { base64: string; mime: string }): Promise<unknown> {
  const r = await extractJson<{ expenses: unknown }>({
    feature: "invoice-email",
    model: "claude-haiku-5-5",
    maxTokens: 3000,
    system: SUPPLIER_INVOICE_SYSTEM,
    content: [docBlock(file), { type: "text", text: "List the expense lines on this freelancer's invoice." }],
    schema: objectSchema({ expenses: expensesSchema }),
  });
  return r.expenses;
}

/** Claude reads the invoice and picks from the budget lines given. Throws ClaudeOutputError when it can't. */
export async function readInvoice(file: { base64: string; mime: string }, lines: LineOption[]): Promise<{ facts: InvoiceFacts; picks: AiPick[] }> {
  const doc = file.mime === "application/pdf"
    ? pdfBlock(file.base64)
    : { type: "image" as const, source: { type: "base64" as const, media_type: file.mime as "image/jpeg" | "image/png" | "image/gif" | "image/webp", data: file.base64 } };
  const budget = lines.length ? candidateText(lines) : "(no budget lines)";
  const res = await extractJson<InvoiceFacts & { picks: AiPick[] }>({
    feature: "invoice-match",
    model: "claude-sonnet-5-5",
    maxTokens: 4000,
    system: "You file supplier invoices against theatre production budgets for Production Solutions Group (PSG). Read only what the invoice shows; use null for anything it doesn't. Never invent a figure, reference or name.",
    content: [doc, {
      type: "text",
      text: `Read this supplier invoice, then say where in our budgets it belongs.

Our budgets (LINE = a budget line, ITEM = a spend item already on that line):
${budget}

Picks: up to 3, best first. Each pick is a LINE id from the list above, and either the ITEM id on that line it pays for, or null if it needs a new spend item on that line. Prefer an existing ITEM when the supplier, PO number or what was supplied fits it. Weigh the show or venue the invoice names, the supplier, what was supplied, and which department buys that kind of thing. Only use ids from the list. If nothing fits, return no picks.
confidence: high when the PO number or the same supplier on a matching item makes it clear; medium when the department clearly fits; low when it's a guess.
reason: one short sentence naming the evidence on the invoice.`,
    }],
    schema: objectSchema({
      ...factsSchema,
      picks: {
        type: "array",
        items: objectSchema({
          lineId: { type: "integer" },
          expenseId: nullable("integer"),
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          reason: { type: "string" },
        }),
      },
    }),
  });
  const { picks, ...facts } = res;
  return { facts, picks: Array.isArray(picks) ? picks : [] };
}
