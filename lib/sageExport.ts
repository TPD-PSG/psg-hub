// Sage 50 export (6 Dec 2026): what's ready to go into Sage, the file, and the batches made so far.
// Each export takes only what hasn't gone before and marks it; a batch can be put back if Sage's import fails.
// Two Sage companies (13 Dec 2026): PSG (with Rentals/Crewing and PSG Apps) and TWS, its own Sage company with
// its own codes, settings, account codes and file. A company's book is Entity.sageBook; no company = PSG's.
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import type { Book } from "@/lib/nominalCore";
import { billNominal } from "@/lib/poBudgetCore";
import { SAGE_DEFAULTS, writeOffRow, adjustmentRows, expenseRow, bankLineRow, goodAccountRef, invoiceRows, paymentRow, reversalRows, sageCsv, sageAccountsCsv, sameName, suggestAccountRef, type SageAccount, type SageRow, type SageSettings } from "@/lib/sageCore";

const KEYS: Record<keyof SageSettings, string> = {
  salesNominal: "sage.salesNominal", purchaseNominal: "sage.purchaseNominal", bankNominal: "sage.bankNominal",
  department: "sage.department", standardTax: "sage.standardTax", zeroTax: "sage.zeroTax", noVatTax: "sage.noVatTax", badDebtNominal: "sage.badDebtNominal",
};

// TWS's settings are kept under "sage.tws.…"
const keyOf = (key: string, book: Book) => (book === "tws" ? key.replace(/^sage\./, "sage.tws.") : key);

export async function sageSettings(book: Book = "psg"): Promise<SageSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(KEYS).map(k => keyOf(k, book)) } } });
  return Object.fromEntries(Object.entries(KEYS).map(([k, key]) => [k, rows.find(r => r.key === keyOf(key, book))?.value || SAGE_DEFAULTS[k as keyof SageSettings]])) as SageSettings;
}
export async function saveSageSettings(s: SageSettings, book: Book = "psg") {
  await prisma.$transaction(Object.entries(KEYS).map(([k, key]) => prisma.setting.upsert({ where: { key: keyOf(key, book) }, create: { key: keyOf(key, book), value: s[k as keyof SageSettings] }, update: { value: s[k as keyof SageSettings] } })));
}

/** The companies whose books are in TWS's Sage. */
export async function twsBookIds(): Promise<number[]> {
  return (await prisma.entity.findMany({ where: { sageBook: "tws" }, select: { id: true } })).map(e => e.id);
}
/** Records whose company is in this book (no company = PSG's). */
export function inBook(book: Book, tws: number[]): { entityId?: unknown; OR?: unknown[] } {
  return book === "tws" ? { entityId: { in: tws } } : { OR: [{ entityId: null }, { entityId: { notIn: tws } }] };
}

export type Held = { kind: "invoice" | "payment" | "expense"; id: number; type: "sales" | "purchase"; party: string; partyId: number | null; reference: string; amount: number; why: string };

const INV_SELECT = {
  id: true, type: true, kind: true, party: true, number: true, reference: true, description: true, issueDate: true, createdAt: true, netAmount: true, vatAmount: true,
  clientId: true, supplierId: true, sageExportId: true, entityId: true, purchaseOrderId: true,
  client: { select: { accountRef: true, twsAccountRef: true } }, supplier: { select: { accountRef: true, defaultNominal: true, twsAccountRef: true, twsDefaultNominal: true } },
  lines: { select: { quantity: true, unitPrice: true, vatRate: true, nominalCode: true } }, nominalCode: true,
} as const;

type InvRow = { id: number; type: string; kind: string; party: string; number: string | null; reference: string | null; description: string | null; issueDate: Date | null; createdAt: Date; netAmount: number; vatAmount: number;
  clientId: number | null; supplierId: number | null; entityId: number | null; purchaseOrderId: number | null;
  client: { accountRef: string | null; twsAccountRef: string | null } | null; supplier: { accountRef: string | null; defaultNominal: string | null; twsAccountRef: string | null; twsDefaultNominal: string | null } | null;
  lines: { quantity: number; unitPrice: number; vatRate: number; nominalCode: string | null }[]; nominalCode: string | null };
type Party = { accountRef: string | null; twsAccountRef?: string | null } | null;
/** Their account code in this Sage company: TWS's Sage has its own codes (13 Dec 2026). */
const accountOf = (i: { type: string; client: Party; supplier: Party }, book: Book = "psg") => {
  const p = i.type === "sales" ? i.client : i.supplier;
  return (book === "tws" ? p?.twsAccountRef : p?.accountRef) ?? null;
};
const refOf = (i: { type: string; number: string | null; reference: string | null; id: number }) => (i.type === "sales" ? i.number ?? "" : i.reference || `HUB${i.id}`);
const whyNot = (i: { type: string; clientId: number | null; supplierId: number | null; client: Party; supplier: Party }, book: Book = "psg") => {
  const who = i.type === "sales" ? "client" : "supplier";
  if (!(i.type === "sales" ? i.clientId : i.supplierId)) return `not linked to a ${who} record`;
  const ref = accountOf(i, book);
  if (!ref) return `the ${who} has no ${book === "tws" ? "TWS " : ""}Sage account code`;
  if (!goodAccountRef(ref)) return `the ${who}'s Sage code "${ref}" is longer than Sage's 8 characters`;
  return null;
};
/** POs against budget lines (14 Dec 2026): each PO's budget line nominal code, for the bills against it. */
async function poNominals(invs: { purchaseOrderId: number | null }[]) {
  const ids = [...new Set(invs.map(i => i.purchaseOrderId).filter((x): x is number => x != null))];
  if (!ids.length) return new Map<number, string>();
  const pos = await prisma.purchaseOrder.findMany({ where: { id: { in: ids }, budgetLine: { nominalCode: { not: null } } }, select: { id: true, budgetLine: { select: { nominalCode: true } } } });
  return new Map(pos.filter(p => p.budgetLine?.nominalCode).map(p => [p.id, p.budgetLine!.nominalCode!]));
}
const rowsOf = (i: InvRow, s: SageSettings, book: Book = "psg", poNom: Map<number, string> = new Map()): SageRow[] => invoiceRows({
  type: i.type as "sales" | "purchase", kind: i.kind, account: accountOf(i, book)!, date: i.issueDate ?? i.createdAt, reference: refOf(i),
  details: i.description || i.party, net: i.netAmount, vat: i.vatAmount, lines: i.type === "sales" || i.lines.some(l => l.nominalCode) ? i.lines : undefined,
  nominal: i.type === "purchase" ? billNominal(i.nominalCode, i.purchaseOrderId != null ? poNom.get(i.purchaseOrderId) : null, book === "tws" ? i.supplier?.twsDefaultNominal : i.supplier?.defaultNominal) : i.nominalCode,
}, s).map(r => ({ ...r, extra: i.type === "purchase" ? `HUB${i.id}` : "" }));

/** An invoice's Sage entries as it stands now, or why it can't have any (13 Dec 2026). */
export async function invoiceSageRows(id: number): Promise<{ rows: SageRow[]; reference: string; party: string } | { why: string; reference: string; party: string } | null> {
  const i = await prisma.companyInvoice.findUnique({ where: { id }, select: INV_SELECT });
  if (!i) return null;
  const book: Book = i.entityId && (await twsBookIds()).includes(i.entityId) ? "tws" : "psg";
  const why = whyNot(i, book);
  return why ? { why, reference: refOf(i), party: i.party } : { rows: rowsOf(i, await sageSettings(book), book, await poNominals([i])), reference: refOf(i), party: i.party };
}

/**
 * After an invoice that's in Sage was changed (13 Dec 2026): the correction for the next export, from its
 * entries before the change. Nothing if Sage needn't change; a "fix by hand" note if it can't be worked out.
 */
export async function recordSageChange(invoiceId: number, before: Awaited<ReturnType<typeof invoiceSageRows>>, userId: number, reason: string | null, voided = false) {
  if (!before) return;
  const now = await invoiceSageRows(invoiceId);
  const ref = before.reference || now?.reference || `HUB${invoiceId}`;
  const manual = (note: string) => prisma.sageAdjustment.create({ data: { invoiceId, kind: "manual", note: note.slice(0, 500), reason, byId: userId } });
  if ("why" in before) return manual(`${ref} (${before.party}) changed after it went to Sage, but its old entries couldn't be worked out (${before.why}): put it right in Sage by hand.`);
  const o = { reference: `${ref} ${voided ? "VOID" : "ADJ"}`, details: `${voided ? "Voids" : "Correction to"} ${ref}${reason ? `: ${reason}` : ""}`, date: new Date() };
  if (voided) {
    const rows = reversalRows(before.rows, o);
    return rows.length ? prisma.sageAdjustment.create({ data: { invoiceId, kind: "rows", rows: JSON.stringify(rows), note: `${ref} voided after it went to Sage: reversed in full`, reason, byId: userId } }) : undefined;
  }
  if (!now || "why" in now) return manual(`${ref} (${before.party}) changed after it went to Sage, but it can't go to Sage as it is now (${now && "why" in now ? now.why : "not found"}): put it right in Sage by hand.`);
  const rows = adjustmentRows(before.rows, now.rows, o);
  if (!rows.length) return;
  return prisma.sageAdjustment.create({ data: { invoiceId, kind: "rows", rows: JSON.stringify(rows), note: `${ref} changed after it went to Sage`, reason, byId: userId } });
}

// ── New accounts (13 Dec 2026) ──────────────────────────────────────────────────────────────
// A client or supplier with no code in this Sage company is set up by the export itself: the Hub picks a code
// (Finance can change it first), and the export carries Sage's customer/supplier record file to import first.
// Held back instead if another record with the same name already has a code (probably the same business).
export type NewAccount = { type: "sales" | "purchase"; id: number; name: string; ref: string; chosen: boolean; invoices: number };
type PartyRec = { id: number; name: string; accountRef: string | null; twsAccountRef: string | null; sageNew: boolean; twsSageNew: boolean };
const refField = (book: Book) => (book === "tws" ? "twsAccountRef" : "accountRef") as "accountRef" | "twsAccountRef";
const newField = (book: Book) => (book === "tws" ? "twsSageNew" : "sageNew") as "sageNew" | "twsSageNew";
const setupField = (book: Book) => (book === "tws" ? "twsSageSetupId" : "sageSetupId") as "sageSetupId" | "twsSageSetupId";

async function accountPlan(book: Book, want: { sales: Set<number>; purchase: Set<number> }) {
  const rf = refField(book), nf = newField(book);
  const pick = { id: true, name: true, accountRef: true, twsAccountRef: true, sageNew: true, twsSageNew: true } as const;
  // Everyone waiting for a code, everyone marked new, and everyone with a code (for clashes and same names)
  const [clients, suppliers] = await Promise.all([
    prisma.client.findMany({ where: { OR: [{ id: { in: [...want.sales] } }, { [rf]: { not: null } }, { [nf]: true }] }, select: pick, take: 20000 }),
    prisma.supplier.findMany({ where: { OR: [{ id: { in: [...want.purchase] } }, { [rf]: { not: null } }, { [nf]: true }] }, select: pick, take: 20000 }),
  ]);
  const plan = new Map<string, { ref: string } | { why: string }>(); // "sales:12" → the code to use, or why it can't go
  const fresh: NewAccount[] = [];
  const sage = book === "tws" ? "TWS Sage" : "Sage";
  const side = (type: "sales" | "purchase", list: PartyRec[]) => {
    const who = type === "sales" ? "client" : "supplier";
    const taken = new Set(list.map(p => p[rf]).filter((r): r is string => !!r));
    const coded = list.filter(p => p[rf] && !p[nf]);
    for (const p of list) {
      if (p[rf] && p[nf]) { fresh.push({ type, id: p.id, name: p.name, ref: p[rf]!, chosen: true, invoices: 0 }); plan.set(`${type}:${p.id}`, { ref: p[rf]! }); continue; }
      if (p[rf] || !(type === "sales" ? want.sales : want.purchase).has(p.id)) continue;
      const twin = coded.find(c => c.id !== p.id && sameName(c.name, p.name));
      if (twin) { plan.set(`${type}:${p.id}`, { why: `another ${who} record, ${twin.name}, has the same name and the ${sage} code ${twin[rf]}: if it's the same business, link the invoice to ${twin.name}; if not, give this one its own code` }); continue; }
      const ref = suggestAccountRef(p.name, taken);
      if (!ref) { plan.set(`${type}:${p.id}`, { why: `the ${who} has no ${sage} account code` }); continue; }
      taken.add(ref);
      fresh.push({ type, id: p.id, name: p.name, ref, chosen: false, invoices: 0 });
      plan.set(`${type}:${p.id}`, { ref });
    }
  };
  side("sales", clients); side("purchase", suppliers);
  return { plan, fresh };
}

/** Sage's record files for the new accounts, customers and suppliers, from what the Hub knows of them. */
async function accountFiles(fresh: NewAccount[], book: Book) {
  const cIds = fresh.filter(a => a.type === "sales").map(a => a.id), sIds = fresh.filter(a => a.type === "purchase").map(a => a.id);
  const [clients, suppliers] = await Promise.all([
    cIds.length ? prisma.client.findMany({ where: { id: { in: cIds } }, select: { id: true, name: true, billingName: true, billingAddress: true, address: true, billingEmail: true, website: true, paymentTermsDays: true, contacts: { select: { name: true, email: true, phone: true }, take: 1, orderBy: { id: "asc" } } } }) : [],
    sIds.length ? prisma.supplier.findMany({ where: { id: { in: sIds } }, select: { id: true, name: true, address: true, contactName: true, email: true, phone: true, website: true, paymentTermsDays: true, defaultNominal: true, twsDefaultNominal: true } }) : [],
  ]);
  const refOfNew = (type: string, id: number) => fresh.find(a => a.type === type && a.id === id)!.ref;
  const customers: SageAccount[] = clients.map(c => ({ ref: refOfNew("sales", c.id), name: c.billingName || c.name, address: c.billingAddress || c.address, contact: c.contacts[0]?.name, phone: c.contacts[0]?.phone, email: c.billingEmail || c.contacts[0]?.email, website: c.website, termsDays: c.paymentTermsDays }));
  const supp: SageAccount[] = suppliers.map(x => ({ ref: refOfNew("purchase", x.id), name: x.name, address: x.address, contact: x.contactName, phone: x.phone, email: x.email, website: x.website, termsDays: x.paymentTermsDays, nominal: book === "tws" ? x.twsDefaultNominal : x.defaultNominal }));
  return { customersCsv: customers.length ? sageAccountsCsv(customers) : null, suppliersCsv: supp.length ? sageAccountsCsv(supp) : null };
}

/** Everything not yet in one Sage company: the rows that can go, and what's held back and why. */
export async function pending(book: Book = "psg") {
  const s = await sageSettings(book);
  const tws = await twsBookIds();
  const mine = inBook(book, tws) as Prisma.CompanyInvoiceWhereInput;
  const invs = await prisma.companyInvoice.findMany({
    where: {
      AND: [mine],
      sageExportId: null, status: { not: "void" }, // a voided one that never went needn't go
      OR: [
        { type: "sales", number: { not: null } }, // numbered sales invoices and credit notes
        { type: "purchase", OR: [{ approval: "approved" }, { approval: null }] }, // approved supplier invoices
      ],
    },
    select: INV_SELECT, orderBy: { id: "asc" }, take: 5000,
  });
  const pays = await prisma.invoicePayment.findMany({
    where: { sageExportId: null, kind: { not: "refund" }, fromSage: false, invoice: mine }, // refunds go on the "fix by hand" list instead; ones read in from Sage are there already
    select: { id: true, amount: true, paidOn: true, method: true, kind: true, vatRelief: true, invoice: { select: INV_SELECT } },
    orderBy: { id: "asc" }, take: 5000,
  });

  // Who needs a code: the clients and suppliers of what's waiting, not yet in this Sage company
  const want = { sales: new Set<number>(), purchase: new Set<number>() };
  for (const i of [...invs, ...pays.filter(p => p.invoice.sageExportId == null).map(p => p.invoice)]) {
    const pid = i.type === "sales" ? i.clientId : i.supplierId;
    if (pid && !accountOf(i, book)) want[i.type === "sales" ? "sales" : "purchase"].add(pid);
  }
  const { plan, fresh } = await accountPlan(book, want);
  const keyOfParty = (i: { type: string; clientId: number | null; supplierId: number | null }) => `${i.type === "sales" ? "sales" : "purchase"}:${i.type === "sales" ? i.clientId : i.supplierId}`;
  const planWhy = (i: { type: string; clientId: number | null; supplierId: number | null }) => {
    const got = plan.get(keyOfParty(i));
    return got && "why" in got ? got.why : null;
  };
  // New ones go with the code picked for them (in memory only: it's saved when the export is made)
  for (const i of [...invs, ...pays.map(p => p.invoice)]) {
    const got = plan.get(keyOfParty(i));
    const party = i.type === "sales" ? i.client : i.supplier;
    if (got && "ref" in got && party) party[refField(book)] = got.ref;
  }

  const rows: SageRow[] = [], held: Held[] = [];
  const poNom = await poNominals(invs);
  const invIds: number[] = [], payIds: number[] = [];
  const going = new Set<number>();

  for (const i of invs) {
    const why = planWhy(i) ?? whyNot(i, book);
    const gross = Math.round((i.netAmount + i.vatAmount) * 100) / 100;
    if (why) { held.push({ kind: "invoice", id: i.id, type: i.type as "sales" | "purchase", party: i.party, partyId: i.type === "sales" ? i.clientId : i.supplierId, reference: refOf(i), amount: gross, why }); continue; }
    rows.push(...rowsOf(i, s, book, poNom));
    invIds.push(i.id); going.add(i.id);
    const n = fresh.find(f => `${f.type}:${f.id}` === keyOfParty(i));
    if (n) n.invoices++;
  }
  for (const p of pays) {
    const i = p.invoice;
    const inSage = i.sageExportId != null || going.has(i.id);
    if (!inSage) {
      // Its invoice hasn't gone (held back, or a draft/unapproved one): the payment waits for it
      const why = (i.type === "sales" && !i.number) ? "its invoice has no number yet" : planWhy(i) ?? whyNot(i, book) ?? "its invoice hasn't been approved";
      held.push({ kind: "payment", id: p.id, type: i.type as "sales" | "purchase", party: i.party, partyId: i.type === "sales" ? i.clientId : i.supplierId, reference: refOf(i), amount: p.amount, why });
      continue;
    }
    rows.push(p.kind === "write_off"
      ? writeOffRow({ account: accountOf(i, book)!, date: p.paidOn, reference: refOf(i), amount: p.amount, invNet: i.netAmount, invVat: i.vatAmount, vatRelief: p.vatRelief }, s)
      : paymentRow({ type: i.type as "sales" | "purchase", account: accountOf(i, book)!, date: p.paidOn, reference: refOf(i), amount: p.amount, method: p.method }, s));
    payIds.push(p.id);
  }
  // Paid expenses (7 Dec 2026): a bank payment each, to its nominal code. Only ones marked paid since then
  // (paidAt set): older ones are in Sage already. One with no code waits until Finance codes it.
  const expIds: number[] = [];
  const exps = await prisma.productionExpense.findMany({
    // a show's expenses go to its company's Sage; ones with no show go to PSG's
    where: { status: "paid", paidAt: { not: null }, sageExportId: null, ...(book === "tws" ? { productionLink: { entityId: { in: tws } } } : { OR: [{ productionId: null }, { productionLink: inBook("psg", tws) as Prisma.ProductionWhereInput }] }) },
    select: { id: true, description: true, supplier: true, netAmount: true, vatAmount: true, date: true, paidAt: true, nominalCode: true },
    orderBy: { id: "asc" }, take: 5000,
  });
  for (const e of exps) {
    const gross = Math.round((e.netAmount + e.vatAmount) * 100) / 100;
    if (!e.nominalCode) { held.push({ kind: "expense", id: e.id, type: "purchase", party: e.supplier || e.description, partyId: null, reference: `EXP${e.id}`, amount: gross, why: "it has no nominal code" }); continue; }
    rows.push(expenseRow({ id: e.id, date: e.date ?? e.paidAt!, details: e.supplier ? `${e.supplier}: ${e.description}` : e.description, net: e.netAmount, vat: e.vatAmount, nominal: e.nominalCode }, s));
    expIds.push(e.id);
  }
  // Wise lines coded straight to the books (13 Dec 2026): direct debits, fees, anything with no invoice
  const bankIds: number[] = [];
  const coded = await prisma.bankLine.findMany({ where: { status: "coded", sageExportId: null, currency: "GBP", ...(inBook(book, tws) as Prisma.BankLineWhereInput) }, select: { id: true, direction: true, date: true, details: true, amount: true, vat: true, nominalCode: true, taxCode: true }, orderBy: { id: "asc" }, take: 5000 });
  for (const l of coded) {
    if (!l.nominalCode) continue;
    rows.push(bankLineRow({ id: l.id, direction: l.direction, date: l.date, details: l.details || "Wise", amount: l.amount, vat: l.vat ?? 0, nominal: l.nominalCode, tax: l.taxCode || "none" }, s));
    bankIds.push(l.id);
  }
  // Corrections to invoices already in Sage (13 Dec 2026)
  const adjIds: number[] = [];
  const adjs = await prisma.sageAdjustment.findMany({ where: { kind: "rows", sageExportId: null, invoice: { sageExportId: { not: null }, ...mine } }, select: { id: true, rows: true }, orderBy: { id: "asc" }, take: 2000 });
  for (const a of adjs) {
    let list: SageRow[] = [];
    try { list = JSON.parse(a.rows ?? "[]"); } catch { list = []; }
    if (!list.length) continue;
    rows.push(...list); adjIds.push(a.id);
  }
  // A picked code only goes if something of theirs goes with it; one Finance chose stays until it goes
  const newAccounts = fresh.filter(f => f.chosen || f.invoices > 0);
  return { settings: s, rows, held, invIds, payIds, expIds, adjIds, bankIds, newAccounts };
}

/** Counts and totals by Sage type, for the screen and the batch list. */
export function summary(rows: SageRow[]) {
  const by: Record<string, { count: number; net: number; tax: number }> = {};
  for (const r of rows) {
    const b = by[r.type] ?? { count: 0, net: 0, tax: 0 };
    b.count++; b.net = Math.round((b.net + r.net) * 100) / 100; b.tax = Math.round((b.tax + r.tax) * 100) / 100;
    by[r.type] = b;
  }
  return by;
}

/** Makes a batch: the file, kept so it can be downloaded again, and everything in it marked. */
export async function makeExport(userId: number, book: Book = "psg") {
  const p = await pending(book);
  if (!p.rows.length && !p.newAccounts.length) return { error: "Nothing new to export" };
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const csv = sageCsv(p.rows, p.settings, me?.name ?? "");
  const files = await accountFiles(p.newAccounts, book);
  const rf = refField(book), nf = newField(book), sf = setupField(book);
  const made = await prisma.$transaction(async tx => {
    const exp = await tx.sageExport.create({ data: { book, byId: userId, rows: p.rows.length, invoices: p.invIds.length, payments: p.payIds.length, expenses: p.expIds.length, summary: JSON.stringify(summary(p.rows)), csv, ...files } });
    // New accounts keep the code they went with, marked as set up by this export
    for (const a of p.newAccounts) {
      const clash = a.type === "sales"
        ? await tx.client.findFirst({ where: { [rf]: a.ref, id: { not: a.id } }, select: { name: true } })
        : await tx.supplier.findFirst({ where: { [rf]: a.ref, id: { not: a.id } }, select: { name: true } });
      if (clash) throw new Error(`${clash.name} already has the Sage code ${a.ref}: change ${a.name}'s code and try again`);
      const data = { [rf]: a.ref, [nf]: false, [sf]: exp.id };
      if (a.type === "sales") await tx.client.update({ where: { id: a.id }, data });
      else await tx.supplier.update({ where: { id: a.id }, data });
    }
    // Only what's still unexported, in case two people press it at once
    const a = await tx.companyInvoice.updateMany({ where: { id: { in: p.invIds }, sageExportId: null }, data: { sageExportId: exp.id } });
    const b = await tx.invoicePayment.updateMany({ where: { id: { in: p.payIds }, sageExportId: null }, data: { sageExportId: exp.id } });
    const c = await tx.productionExpense.updateMany({ where: { id: { in: p.expIds }, sageExportId: null }, data: { sageExportId: exp.id } });
    const d = await tx.sageAdjustment.updateMany({ where: { id: { in: p.adjIds }, sageExportId: null }, data: { sageExportId: exp.id } });
    const e = await tx.bankLine.updateMany({ where: { id: { in: p.bankIds }, sageExportId: null }, data: { sageExportId: exp.id } });
    if (a.count !== p.invIds.length || b.count !== p.payIds.length || c.count !== p.expIds.length || d.count !== p.adjIds.length || e.count !== p.bankIds.length) throw new Error("Someone else exported at the same time: try again");
    return { id: exp.id };
  });
  await logInvoice(p.invIds, "sage", userId, { detail: `Exported to ${book === "tws" ? "TWS's " : ""}Sage (export ${made.id})` });
  if (p.adjIds.length) {
    const fixed = await prisma.sageAdjustment.findMany({ where: { id: { in: p.adjIds } }, select: { invoiceId: true } });
    await logInvoice([...new Set(fixed.map(f => f.invoiceId))], "sage", userId, { detail: `Correction sent to Sage (export ${made.id})` });
  }
  return made;
}

/** Puts a batch back (Sage's import failed): its invoices and payments go out again next time. */
export async function undoExport(id: number, userId: number) {
  const exp = await prisma.sageExport.findUnique({ where: { id }, select: { id: true, undoneAt: true, book: true } });
  if (!exp) return { error: "Not found", status: 404 };
  if (exp.undoneAt) return { error: "It's already been put back", status: 409 };
  // Only the latest: a later batch's payments may belong to this batch's invoices
  const later = await prisma.sageExport.findFirst({ where: { id: { gt: id }, undoneAt: null, book: exp.book }, select: { id: true } });
  if (later) return { error: "Put back the later exports first: only the latest one can be put back", status: 409 };
  const ids = (await prisma.companyInvoice.findMany({ where: { sageExportId: id }, select: { id: true } })).map(i => i.id);
  await prisma.$transaction([
    prisma.companyInvoice.updateMany({ where: { sageExportId: id }, data: { sageExportId: null } }),
    prisma.invoicePayment.updateMany({ where: { sageExportId: id }, data: { sageExportId: null } }),
    prisma.productionExpense.updateMany({ where: { sageExportId: id }, data: { sageExportId: null } }),
    prisma.sageAdjustment.updateMany({ where: { sageExportId: id }, data: { sageExportId: null } }),
    prisma.bankLine.updateMany({ where: { sageExportId: id }, data: { sageExportId: null } }),
    // An invoice going to Sage again goes as it is now, so its waiting corrections aren't needed
    prisma.sageAdjustment.deleteMany({ where: { invoiceId: { in: ids }, kind: "rows" } }),
    prisma.sageExport.update({ where: { id }, data: { undoneAt: new Date(), undoneById: userId } }),
    // Accounts it set up go again next time, with the same code
    prisma.client.updateMany({ where: { [setupField(exp.book as Book)]: id }, data: { [newField(exp.book as Book)]: true, [setupField(exp.book as Book)]: null } }),
    prisma.supplier.updateMany({ where: { [setupField(exp.book as Book)]: id }, data: { [newField(exp.book as Book)]: true, [setupField(exp.book as Book)]: null } }),
  ]);
  await logInvoice(ids, "sage", userId, { detail: `Sage export ${id} put back: it goes to Sage again next time` });
  return { ok: true };
}
