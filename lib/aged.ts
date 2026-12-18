// Aged debtors and creditors, and client statements (6 Dec 2026), from the database.
//   Debtors: issued sales invoices with money left on them (after part payments and credit notes),
//   and invoiced PM fee stages not yet paid. Creditors: supplier invoices not yet paid in full, due on
//   the supplier's terms. Grouped by client or supplier record, else by the name on the invoice.
import { prisma } from "@/lib/prisma";
import { invoiceSettings } from "@/lib/salesInvoices";
import { dueOf } from "./moneyOwed.ts";
import { agedByParty, dueWithTerms, type AgedItem, type StatementInvoice } from "./agedCore.ts";
import { billingTo } from "./clients.ts";

type EntityFilter = number | "none" | null;
const r2 = (n: number) => Math.round(n * 100) / 100;
const nameKey = (s: string) => `n:${s.trim().toLowerCase().replace(/\s+/g, " ")}`;
const entityWhere = (e: EntityFilter) => (e == null ? {} : e === "none" ? { entityId: null } : { entityId: e });

/** The ?entity= filter: a company id, "none" (no company set), or everyone. */
export function entityParam(req: { nextUrl: { searchParams: URLSearchParams } }): EntityFilter {
  const e = req.nextUrl.searchParams.get("entity");
  return e === "none" ? "none" : e && /^\d+$/.test(e) ? Number(e) : null;
}

export async function debtorItems(entity: EntityFilter = null): Promise<AgedItem[]> {
  const [invs, fees] = await Promise.all([
    prisma.companyInvoice.findMany({
      where: { type: "sales", kind: "invoice", status: { notIn: ["draft", "void"] }, ...entityWhere(entity) },
      select: {
        id: true, number: true, reference: true, description: true, party: true, issueDate: true, dueDate: true, createdAt: true, netAmount: true, vatAmount: true, paidAmount: true,
        client: { select: { id: true, name: true, billingName: true, accountRef: true, billingEmail: true, contacts: { where: { billing: true }, select: { billing: true, email: true }, orderBy: { id: "asc" } } } },
      },
      take: 10000,
    }),
    prisma.feeStage.findMany({
      where: {
        invoicedAt: { not: null }, paidAt: null, OR: [{ invoiceId: null }, { invoice: { status: "void" } }], // linked ones count through their invoice (12 Dec 2026)
        ...(entity == null ? {} : { production: entity === "none" ? { entityId: null } : { entityId: entity } }),
      },
      select: { id: true, label: true, amount: true, dueDate: true, invoicedAt: true, production: { select: { name: true, bdClient: { select: { id: true, name: true, accountRef: true, billingEmail: true, contacts: { where: { billing: true }, select: { billing: true, email: true }, orderBy: { id: "asc" } } } } } } },
    }),
  ]);
  return [
    ...invs.map(i => ({
      partyKey: i.client ? `c:${i.client.id}` : nameKey(i.party), party: i.client?.name ?? i.party, partyId: i.client?.id ?? null,
      accountRef: i.client?.accountRef ?? null, email: billingTo(i.client?.billingEmail, i.client?.contacts),
      id: i.id, reference: i.number ?? i.reference, description: i.description, issueDate: i.issueDate ?? i.createdAt, due: dueOf(i),
      left: r2(i.netAmount + i.vatAmount - i.paidAmount),
    })),
    ...fees.map(f => {
      const c = f.production.bdClient;
      const party = c?.name ?? f.production.name;
      return {
        partyKey: c ? `c:${c.id}` : nameKey(party), party, partyId: c?.id ?? null, accountRef: c?.accountRef ?? null, email: c ? billingTo(c.billingEmail, c.contacts) : null,
        id: -f.id, reference: null, description: `PM fee: ${f.label} (${f.production.name})`, issueDate: f.invoicedAt, due: dueOf({ dueDate: f.dueDate, issueDate: f.invoicedAt }),
        left: r2(f.amount),
      };
    }),
  ];
}

export async function creditorItems(entity: EntityFilter = null): Promise<AgedItem[]> {
  const invs = await prisma.companyInvoice.findMany({
    where: { type: "purchase", kind: "invoice", status: { not: "void" }, ...entityWhere(entity) },
    select: {
      id: true, reference: true, description: true, party: true, issueDate: true, dueDate: true, createdAt: true, netAmount: true, vatAmount: true, paidAmount: true, status: true,
      supplier: { select: { id: true, name: true, accountRef: true, email: true, paymentTermsDays: true } },
    },
    take: 10000,
  });
  return invs.filter(i => i.status !== "paid").map(i => ({
    partyKey: i.supplier ? `s:${i.supplier.id}` : nameKey(i.party), party: i.supplier?.name ?? i.party, partyId: i.supplier?.id ?? null,
    accountRef: i.supplier?.accountRef ?? null, email: i.supplier?.email ?? null,
    id: i.id, reference: i.reference, description: i.description, issueDate: i.issueDate ?? i.createdAt, due: dueWithTerms(i, i.supplier?.paymentTermsDays),
    left: r2(i.netAmount + i.vatAmount - i.paidAmount),
  }));
}

export async function aged(side: "debtors" | "creditors", entity: EntityFilter = null, today = new Date()) {
  const items = (side === "debtors" ? await debtorItems(entity) : await creditorItems(entity)).filter(i => i.left > 0.004);
  return { items, parties: agedByParty(items, today) };
}

/** A client's invoices, credit notes, payments and PM fees, for a statement. */
export async function statementData(clientId: number) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, name: true, billingName: true, billingAddress: true, address: true, billingEmail: true, accountRef: true, contacts: { where: { billing: true }, select: { billing: true, email: true }, orderBy: { id: "asc" } } },
  });
  if (!client) return null;
  const [invs, fees, holder, settings] = await Promise.all([
    prisma.companyInvoice.findMany({
      where: { type: "sales", clientId, number: { not: null }, status: { not: "void" } },
      select: {
        kind: true, number: true, reference: true, description: true, issueDate: true, createdAt: true, dueDate: true, netAmount: true, vatAmount: true, paidAmount: true,
        creditFor: { select: { number: true } }, payments: { select: { amount: true, paidOn: true, method: true, kind: true } },
      },
      orderBy: { id: "asc" }, take: 5000,
    }),
    prisma.feeStage.findMany({
      where: { invoicedAt: { not: null }, production: { bdClientId: clientId }, OR: [{ invoiceId: null }, { invoice: { status: "void" } }] },
      select: { label: true, amount: true, dueDate: true, invoicedAt: true, paidAt: true, production: { select: { name: true } } },
    }),
    // Statements cover every company (one VAT registration, one shared bank): the bank and logo of
    // whichever company holds the bank account
    prisma.entity.findFirst({
      where: { archived: false, bankWithId: null, OR: [{ bankAccountNumber: { not: null } }, { bankIban: { not: null } }] },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: {
        id: true, name: true, shortName: true, address: true, logoKey: true, logoData: true, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true,
        companyProfile: { select: { legalName: true, companyNumber: true, vatNumber: true, registeredAddress: true, tradingAddress: true, email: true, phone: true } },
      },
    }),
    invoiceSettings(),
  ]);
  const items: StatementInvoice[] = [
    ...invs.map(i => ({
      kind: i.kind === "credit" ? "credit" as const : "invoice" as const, number: i.number, reference: i.reference, description: i.description,
      issueDate: i.issueDate, createdAt: i.createdAt, dueDate: i.kind === "credit" ? null : dueOf(i), gross: r2(i.netAmount + i.vatAmount),
      paidAmount: i.paidAmount, creditForNumber: i.creditFor?.number ?? null, payments: i.payments,
    })),
    ...fees.map(f => ({
      kind: "invoice" as const, number: "PM fee", reference: null, description: `${f.label} (${f.production.name})`,
      issueDate: f.invoicedAt, createdAt: f.invoicedAt!, dueDate: dueOf({ dueDate: f.dueDate, issueDate: f.invoicedAt }), gross: r2(f.amount),
      paidAmount: f.paidAt ? r2(f.amount) : 0, payments: f.paidAt ? [{ amount: r2(f.amount), paidOn: f.paidAt, method: null }] : [],
    })),
  ];
  const f = settings.from, p = holder?.companyProfile;
  return {
    client: {
      id: client.id, name: client.billingName || client.name, address: client.billingAddress || client.address || null,
      email: billingTo(client.billingEmail, client.contacts), accountRef: client.accountRef, // with the billing contact (13 Dec 2026)
    },
    items,
    from: {
      name: f.name || p?.legalName || holder?.name || "Production Solutions Group",
      shortName: holder?.shortName ?? null, entityId: holder?.id ?? null, // which Finance signature the email gets
      address: f.address || p?.tradingAddress || p?.registeredAddress || holder?.address || null,
      companyNumber: f.companyNumber || p?.companyNumber || null, vatNumber: f.vatNumber || p?.vatNumber || null,
      email: f.email || process.env.FINANCE_INVOICES_MAILBOX?.trim() || p?.email || null, phone: f.phone || p?.phone || null,
      logoUrl: holder && (holder.logoKey || holder.logoData) ? `/api/entities/${holder.id}/logo` : null,
    },
    bank: holder ? { name: holder.bankAccountName || holder.name, sortCode: holder.bankSortCode, accountNumber: holder.bankAccountNumber, iban: holder.bankIban } : null,
  };
}
export type StatementData = NonNullable<Awaited<ReturnType<typeof statementData>>>;
