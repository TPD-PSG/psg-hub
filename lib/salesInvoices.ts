// Proper sales invoices (6 Dec 2026): the one shared number run (Finance sets the prefix and next
// number to carry on from Sage 50), payments and credit notes settling an invoice, and everything the
// invoice PDF prints.
import { prisma } from "@/lib/prisma";
import { formatNumber, lineTotals } from "@/lib/salesInvoiceCore";
import { dueFrom } from "@/lib/invoiceParties";
import { londonToday } from "./today";

export const INVOICE_KEYS = { prefix: "invoiceNumberPrefix", next: "invoiceNextNumber", footer: "invoiceFooter" } as const;
/** Our details printed top left of every invoice (one VAT registration for the group). Finance can
 *  change them under Invoice settings; until then they're what the Sage 50 invoices show. */
export const FROM_KEYS = {
  name: "invoiceFromName", address: "invoiceFromAddress", phone: "invoiceFromPhone",
  email: "invoiceFromEmail", vatNumber: "invoiceFromVat", companyNumber: "invoiceFromCompanyNo",
} as const;
export type InvoiceFrom = Record<keyof typeof FROM_KEYS, string>;
export const FROM_DEFAULTS: InvoiceFrom = {
  name: "Production Solutions Group Limited",
  address: "Unit 2\nCockshute Industrial Estate\nStoke on Trent\nST4 7AW",
  phone: "020 7362 9000",
  email: "finance@production-solutions.group",
  vatNumber: "476599619",
  companyNumber: "",
};
export const DEFAULT_PREFIX = ""; // Sage 50 numbers are plain (3145)
export const DEFAULT_NEXT = 1001;

export async function invoiceSettings() {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...Object.values(INVOICE_KEYS), ...Object.values(FROM_KEYS)] } } });
  const get = (k: string) => rows.find(r => r.key === k)?.value;
  const next = Number(get(INVOICE_KEYS.next));
  return {
    prefix: get(INVOICE_KEYS.prefix) ?? DEFAULT_PREFIX,
    next: Number.isInteger(next) && next > 0 ? next : DEFAULT_NEXT,
    footer: get(INVOICE_KEYS.footer) ?? "",
    from: Object.fromEntries(Object.entries(FROM_KEYS).map(([k, key]) => [k, get(key) ?? FROM_DEFAULTS[k as keyof InvoiceFrom]])) as InvoiceFrom,
    set: rows.some(r => r.key === INVOICE_KEYS.next), // false until Finance has set where to carry on from
  };
}

/** Gives an invoice (or credit note) the next number in the run, once. Skips any already used. */
/** A credit note that would take an invoice's credits past what it was for (round 5 audit, 13 Dec 2026). */
export class OverCredited extends Error {}

export async function issueNumber(invoiceId: number): Promise<string> {
  for (let tries = 0; tries < 20; tries++) {
    try {
      return await prisma.$transaction(async tx => {
        const inv = await tx.companyInvoice.findUnique({ where: { id: invoiceId }, select: { number: true, kind: true, creditForId: true, netAmount: true, vatAmount: true } });
        if (inv?.number) return inv.number;
        // A credit note: what's left to credit is checked again now, so two raised at once can't both go out
        if (inv?.kind === "credit" && inv.creditForId) {
          const orig = await tx.companyInvoice.findUnique({ where: { id: inv.creditForId }, select: { netAmount: true, vatAmount: true, number: true } });
          const others = await tx.companyInvoice.findMany({ where: { creditForId: inv.creditForId, id: { not: invoiceId }, number: { not: null }, status: { not: "void" } }, select: { netAmount: true, vatAmount: true } });
          const room = (orig?.netAmount ?? 0) + (orig?.vatAmount ?? 0) - others.reduce((t, c) => t + c.netAmount + c.vatAmount, 0);
          if (inv.netAmount + inv.vatAmount > room + 0.005) throw new OverCredited(`${orig?.number ?? "That invoice"} has only £${Math.max(0, room).toFixed(2)} left to credit, so this credit note can't go out as it is: change its amount or delete it`);
        }
        const rows = await tx.setting.findMany({ where: { key: { in: [INVOICE_KEYS.prefix, INVOICE_KEYS.next] } } });
        const prefix = rows.find(r => r.key === INVOICE_KEYS.prefix)?.value ?? DEFAULT_PREFIX;
        let n = Number(rows.find(r => r.key === INVOICE_KEYS.next)?.value);
        if (!Number.isInteger(n) || n < 1) n = DEFAULT_NEXT;
        while (await tx.companyInvoice.count({ where: { number: formatNumber(prefix, n) } })) n++;
        const number = formatNumber(prefix, n);
        await tx.companyInvoice.update({ where: { id: invoiceId }, data: { number } });
        await tx.setting.upsert({ where: { key: INVOICE_KEYS.next }, create: { key: INVOICE_KEYS.next, value: String(n + 1) }, update: { value: String(n + 1) } });
        return number;
      });
    } catch (e) {
      if (!((e as { code?: string })?.code === "P2002" || /unique constraint|P2002/i.test(String((e as Error)?.message)))) throw e; // someone else took it: try the next
    }
  }
  throw new Error("Couldn't give it a number: try again");
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Works out what's been paid on an invoice: its payments plus any issued credit notes against it.
 * Fully paid → "paid" (paidAt = the last payment); paid status taken off if a payment is removed.
 */
export async function settle(invoiceId: number) {
  const inv = await prisma.companyInvoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, type: true, kind: true, status: true, netAmount: true, vatAmount: true, paidAt: true, sentAt: true, number: true, expenseId: true,
      payments: { select: { amount: true, paidOn: true, kind: true } }, creditNotes: { where: { number: { not: null }, status: { not: "void" } }, select: { netAmount: true, vatAmount: true } } },
  });
  if (!inv || inv.kind === "credit" || inv.status === "void") return null;
  // A write-off settles it like a payment; a refund (money paid back) takes away (13 Dec 2026)
  const paid = r2(inv.payments.reduce((s, p) => s + (p.kind === "refund" ? -p.amount : p.amount), 0) + inv.creditNotes.reduce((s, c) => s + c.netAmount + c.vatAmount, 0));
  const gross = r2(inv.netAmount + inv.vatAmount);
  const full = gross > 0 && paid >= gross - 0.005;
  const last = inv.payments.filter(p => p.kind !== "refund").map(p => p.paidOn).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const notPaid = inv.type === "purchase" ? "received" : inv.sentAt || inv.number ? "sent" : "draft";
  const status = full ? "paid" : inv.status === "paid" ? notPaid : inv.status;
  // A supplier invoice for a show cost: the show's spend item follows whether it's been paid
  if (inv.type === "purchase" && inv.expenseId && full !== (inv.status === "paid")) {
    await prisma.expense.updateMany({ where: { id: inv.expenseId }, data: { issuedForPayment: full } });
  }
  const out = await prisma.companyInvoice.update({
    where: { id: inv.id },
    data: { paidAmount: paid, status, paidAt: full ? (inv.status === "paid" && inv.paidAt ? inv.paidAt : last ?? new Date()) : null },
  });
  // A crew job's fees invoice paid (or not after all): its flag follows (12 Dec 2026)
  if (inv.type === "sales") await (await import("@/lib/flagInvoices")).flagFollowsInvoice(inv.id).catch(() => null);
  return out;
}

/** Saves an invoice's lines and sets its net and VAT from them. No lines: leaves the figures as typed. */
export async function saveLines(invoiceId: number, lines: { description: string; quantity: number; unitPrice: number; vatRate: number; nominalCode?: string | null }[]) {
  await prisma.companyInvoiceLine.deleteMany({ where: { invoiceId } });
  if (!lines.length) return null;
  await prisma.companyInvoiceLine.createMany({ data: lines.map((l, i) => ({ invoiceId, ...l, sortOrder: i })) });
  const t = lineTotals(lines);
  return prisma.companyInvoice.update({ where: { id: invoiceId }, data: { netAmount: t.net, vatAmount: t.vat } });
}

/** Everything the invoice PDF prints. */
export async function invoiceForPdf(id: number) {
  const inv = await prisma.companyInvoice.findUnique({
    where: { id },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      client: { select: { name: true, billingName: true, billingAddress: true, billingEmail: true, address: true, accountRef: true, paymentTermsDays: true } },
      creditFor: { select: { number: true, reference: true } },
      payments: { select: { amount: true, paidOn: true } },
      entity: {
        select: {
          id: true, name: true, shortName: true, slug: true, address: true, logoKey: true, logoData: true, logoMime: true, sageBook: true,
          bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true,
          bankWith: { select: { name: true, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true } },
          companyProfile: { select: { legalName: true, companyNumber: true, vatNumber: true, registeredAddress: true, tradingAddress: true, email: true, phone: true, website: true } },
        },
      },
    },
  });
  if (!inv) return null;
  // Its own template (12 Dec 2026, Toby): a company of its own, e.g. TWS, prints its own name, address,
  // numbers and logo; PSG and its divisions (Rentals, Apps) print PSG's from Invoice settings. Until
  // 19 Dec 2026 TWS also needed its legal name filled in on its profile, or its invoices printed as PSG's:
  // now a company in its own Sage books always prints as itself.
  const own = !!(inv.entity && (inv.entity.sageBook === "tws" || (inv.entity.companyProfile?.legalName && !/^production solutions/i.test(inv.entity.name))));
  // TWS is its own VAT registration (13 Dec 2026), so a company of its own never borrows another company's VAT number
  const vatNumber = inv.entity?.companyProfile?.vatNumber
    ?? (own ? null : (await prisma.companyProfile.findFirst({ where: { vatNumber: { not: null } }, select: { vatNumber: true } }))?.vatNumber ?? null);
  // No company on the invoice: the bank details of whichever company holds them
  const holder = inv.entity ? (inv.entity.bankWith ?? inv.entity)
    : await prisma.entity.findFirst({ where: { bankAccountNumber: { not: null }, bankWithId: null }, select: { name: true, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true } });
  const settings = await invoiceSettings();
  const p = inv.entity?.companyProfile;
  const blank = { name: "", address: "", companyNumber: "", vatNumber: "", email: "", phone: "" };
  const f = own ? blank : settings.from;
  return {
    id: inv.id, kind: inv.kind, number: inv.number, status: inv.status, reference: inv.reference, description: inv.description,
    production: inv.production, issueDate: inv.issueDate?.toISOString() ?? null,
    // Every invoice shows a due date: a draft shows the one it would get if issued today
    dueDate: inv.kind === "credit" ? null : (inv.dueDate ?? dueFrom(inv.issueDate ?? new Date(londonToday()), inv.client?.paymentTermsDays, "sales"))?.toISOString() ?? null,
    netAmount: inv.netAmount, vatAmount: inv.vatAmount, paidAmount: inv.paidAmount, notes: inv.notes,
    currency: inv.currency, exchangeRate: inv.exchangeRate, // another currency: the PDF shows it (13 Dec 2026)
    creditFor: inv.creditFor ? inv.creditFor.number ?? inv.creditFor.reference : null,
    lines: inv.lines.map(l => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, vatRate: l.vatRate })),
    to: {
      name: inv.client?.billingName || inv.party,
      address: inv.client?.billingAddress || inv.client?.address || null,
      email: inv.client?.billingEmail ?? null,
      accountRef: inv.client?.accountRef ?? null,
    },
    // Our details from Invoice settings (as on the Sage invoices); anything left blank there comes
    // from the company's profile
    from: {
      name: f.name || p?.legalName || inv.entity?.name || "Production Solutions Group",
      shortName: inv.entity?.shortName ?? null,
      address: f.address || p?.tradingAddress || p?.registeredAddress || inv.entity?.address || null,
      companyNumber: f.companyNumber || p?.companyNumber || null, vatNumber: f.vatNumber || vatNumber,
      email: f.email || (own ? null : process.env.FINANCE_INVOICES_MAILBOX?.trim()) || p?.email || null, phone: f.phone || p?.phone || null, website: p?.website ?? null,
      // PSG's logo top right (12 Dec 2026, Toby); a company with its own template, its own logo
      logoUrl: own && inv.entity?.slug && inv.entity.logoMime ? `/api/spaces/${inv.entity.slug}/logo` : null,
      own,
    },
    bank: holder && (holder.bankAccountNumber || holder.bankIban)
      ? { name: holder.bankAccountName || holder.name, sortCode: holder.bankSortCode, accountNumber: holder.bankAccountNumber, iban: holder.bankIban }
      : null,
    footer: own ? "" : settings.footer, // Invoice settings' footer is PSG's
  };
}
export type InvoicePdfData = NonNullable<Awaited<ReturnType<typeof invoiceForPdf>>>;
