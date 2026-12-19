// Sending invoice emails (12 Dec 2026): one email to every address, with any CC (e.g. the job's PM),
// from finance@ so it's in its Sent Items and bounces come back there. If finance@ can't send, it goes
// from the Hub with replies to finance@ and a hidden copy (BCC) to finance@, so finance@ always has it.
// Also: the PM to suggest copying in, never added by itself.
import { prisma } from "@/lib/prisma";
import { sendEmail, type MailAttachment } from "@/lib/mail";

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** "a@x.com, b@y.com" → the addresses; error when one is wrong or there are too many. */
export function addressList(v: unknown, what: string, required: boolean): string[] | { error: string } {
  const list = [...new Set((typeof v === "string" ? v : "").split(/[,;]/).map(s => s.trim()).filter(Boolean))];
  if (required && !list.length) return { error: "Put in the email address to send it to (up to 5, separated by commas)" };
  if (list.length > 5 || !list.every(t => EMAIL.test(t))) return { error: `Check the ${what} addresses (up to 5, separated by commas)` };
  return list;
}

export async function sendInvoiceEmail(x: { to: string[]; cc: string[]; subject: string; html: string; attachments: MailAttachment[]; company: string; userId: number; refs?: string[] }) {
  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const base = { to: x.to, cc: x.cc, subject: x.subject, html: x.html, attachments: x.attachments, fromName: `${x.company} accounts`, keep: { kind: "invoice", refs: x.refs, byId: x.userId } };
  if (finance) {
    try { await sendEmail({ ...base, from: finance }); return finance; }
    catch { await sendEmail({ ...base, replyTo: finance, bcc: [finance] }); return "the Hub (copy to finance@)"; }
  }
  const me = await prisma.user.findUnique({ where: { id: x.userId }, select: { email: true } });
  await sendEmail({ ...base, replyTo: me?.email ?? undefined });
  return "the Hub";
}

/** The production manager(s) to offer as a CC: the crew job's PM, the TWS build's PM, or the show's
 *  production manager when their name matches one member of staff. */
export async function pmSuggestions(invoiceIds: number[]): Promise<{ name: string; email: string }[]> {
  const out = new Map<string, string>();
  const add = (u: { name: string | null; email: string | null } | null | undefined) => { if (u?.email && EMAIL.test(u.email)) out.set(u.email.toLowerCase(), u.name ?? u.email); };
  const invs = await prisma.companyInvoice.findMany({
    where: { id: { in: invoiceIds } },
    select: {
      productionId: true,
      financeFlag: { select: { hireId: true, job: { select: { pmUser: { select: { name: true, email: true } } } } } },
      crewExpenses: { select: { hireId: true, offer: { select: { job: { select: { hireId: true } } } } } },
    },
  });
  const hireIds = new Set<number>();
  for (const i of invs) {
    if (i.financeFlag?.hireId) hireIds.add(i.financeFlag.hireId);
    add(i.financeFlag?.job?.pmUser);
    for (const e of i.crewExpenses) { const h = e.hireId ?? e.offer?.job.hireId; if (h) hireIds.add(h); }
  }
  if (hireIds.size) for (const p of await prisma.crewPlan.findMany({ where: { hireId: { in: [...hireIds] }, pmId: { not: null } }, select: { pm: { select: { name: true, email: true } } } })) add(p.pm);
  const prodIds = [...new Set(invs.map(i => i.productionId).filter((x): x is number => !!x))];
  if (prodIds.length) {
    const [prods, staff] = await Promise.all([
      prisma.production.findMany({ where: { id: { in: prodIds } }, select: { productionManager: true } }),
      prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { name: true, email: true } }),
    ]);
    for (const p of prods) for (const n of (p.productionManager ?? "").split(/[\/,&+]| and /i).map(s => s.trim().toLowerCase()).filter(Boolean)) {
      const hits = staff.filter(u => { const full = (u.name ?? "").toLowerCase(); return full === n || full.split(/\s+/)[0] === n; });
      if (hits.length === 1) add(hits[0]);
    }
  }
  return [...out.entries()].map(([email, name]) => ({ name, email }));
}
