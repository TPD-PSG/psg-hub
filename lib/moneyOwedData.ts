// Money owed (5 Dec 2026): what's owed to us, from the database. Unpaid sales invoices (not drafts) and
// PM fee stages that have been invoiced but not paid, each with its company, who to email, and its chases.
import { prisma } from "@/lib/prisma";
import { sameSupplier } from "./invoiceMatchCore.ts";
import { bucketOf, daysOver, dueOf, type BucketKey } from "./moneyOwed.ts";

export type OwedRow = {
  key: string; kind: "inv" | "fee"; id: number;
  party: string; reference: string | null; description: string; production: string | null;
  entity: { id: number; name: string } | null;
  issueDate: string | null; due: string | null; daysOver: number; bucket: BucketKey; gross: number;
  email: string | null; chases: number; emailsSent: number; lastChase: { at: string; kind: string; text: string; by: string | null } | null;
};

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Everything owed to us; entityId filters to one company ("none" = no company set). */
export async function moneyOwed(opts: { entityId?: number | "none" | null; today?: Date } = {}): Promise<OwedRow[]> {
  const today = opts.today ?? new Date();
  const [invoices, fees, clients] = await Promise.all([
    prisma.companyInvoice.findMany({
      where: { type: "sales", kind: "invoice", status: { notIn: ["draft", "paid", "void"] } }, // credit notes reduce their invoice instead (6 Dec 2026)
      select: {
        id: true, reference: true, description: true, party: true, production: true, netAmount: true, vatAmount: true, paidAmount: true, number: true, issueDate: true, dueDate: true, createdAt: true,
        entity: { select: { id: true, name: true } },
        rentalHire: { select: { clientEmail: true, entity: { select: { id: true, name: true } }, client: { select: { billingEmail: true } } } },
      },
    }),
    prisma.feeStage.findMany({
      where: { invoicedAt: { not: null }, paidAt: null, OR: [{ invoiceId: null }, { invoice: { status: "void" } }] }, // linked ones are owed through their invoice (12 Dec 2026)
      select: {
        id: true, label: true, amount: true, dueDate: true, invoicedAt: true,
        production: { select: { name: true, entity: { select: { id: true, name: true } }, bdClient: { select: { name: true, billingEmail: true } } } },
      },
    }),
    prisma.client.findMany({ where: { billingEmail: { not: null } }, select: { name: true, billingName: true, billingEmail: true } }),
  ]);
  const byParty = (party: string) => clients.find(c => sameSupplier(c.name, party) || (c.billingName && sameSupplier(c.billingName, party)))?.billingEmail ?? null;

  const rows: Omit<OwedRow, "chases" | "emailsSent" | "lastChase">[] = [
    ...invoices.map(i => {
      const due = dueOf(i), over = daysOver(due, today);
      return {
        key: `inv:${i.id}`, kind: "inv" as const, id: i.id, party: i.party, reference: i.number ?? i.reference, description: i.description, production: i.production,
        entity: i.entity ?? i.rentalHire?.entity ?? null,
        issueDate: ymd(i.issueDate), due: ymd(due), daysOver: over, bucket: bucketOf(over), gross: r2(i.netAmount + i.vatAmount - i.paidAmount), // what's left after part payments and credit notes
        email: i.rentalHire?.clientEmail ?? i.rentalHire?.client?.billingEmail ?? byParty(i.party),
      };
    }),
    ...fees.map(f => {
      const due = dueOf({ dueDate: f.dueDate, issueDate: f.invoicedAt }), over = daysOver(due, today);
      const party = f.production.bdClient?.name ?? f.production.name;
      return {
        key: `fee:${f.id}`, kind: "fee" as const, id: f.id, party, reference: null, description: `PM fee: ${f.label}`, production: f.production.name,
        entity: f.production.entity ?? null,
        issueDate: ymd(f.invoicedAt), due: ymd(due), daysOver: over, bucket: bucketOf(over), gross: r2(f.amount),
        email: f.production.bdClient?.billingEmail ?? byParty(party),
      };
    }),
  ];
  const wanted = rows.filter(r => opts.entityId == null ? true : opts.entityId === "none" ? !r.entity : r.entity?.id === opts.entityId);

  const chases = wanted.length ? await prisma.moneyChase.findMany({
    where: { key: { in: wanted.map(r => r.key) } }, orderBy: { at: "desc" },
    select: { key: true, kind: true, text: true, emailedTo: true, at: true, by: { select: { name: true } } },
  }) : [];
  return wanted.map(r => {
    const mine = chases.filter(c => c.key === r.key);
    const last = mine[0];
    return {
      ...r, email: r.email ?? mine.find(c => c.emailedTo)?.emailedTo ?? null,
      chases: mine.length, emailsSent: mine.filter(c => c.kind === "email").length,
      lastChase: last ? { at: last.at.toISOString(), kind: last.kind, text: last.text, by: last.by?.name ?? null } : null,
    };
  }).sort((a, b) => b.daysOver - a.daysOver || b.gross - a.gross);
}
