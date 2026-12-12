// Bounced invoice emails (12 Dec 2026): the rules, free of the database and Graph so tests can check them.
// An invoice email bounces back to finance@ as "Undeliverable: Invoice 3140 from Production Solutions
// Group". The import spots these, finds the invoices by the numbers in the subject, and marks them.

/** Is this email a bounce (a delivery failure report)? */
export function isBounce(m: { subject?: string | null; fromAddress?: string | null; fromName?: string | null }) {
  const subj = (m.subject ?? "").trim();
  const from = `${m.fromAddress ?? ""} ${m.fromName ?? ""}`.toLowerCase();
  const subjectSays = /^(undeliverable|undelivered mail|delivery (status notification \(failure\)|has failed|failure)|mail delivery (failed|failure|subsystem)|returned mail|failure notice|non[- ]?delivery)/i.test(subj);
  const fromSays = /(postmaster|mailer-daemon|microsoftexchange|mail delivery (subsystem|system))/.test(from);
  return subjectSays || (fromSays && /invoice|credit note/i.test(subj));
}

/** The original subject inside the bounce's: "Undeliverable: Invoices 3140 and 3144 from PSG" → that. */
export function originalSubject(subject: string) {
  return subject.replace(/^((undeliverable|undelivered mail returned to sender|delivery (status notification \(failure\)|has failed|failure)|returned mail|failure notice|mail delivery failed[^:]*)\s*:\s*)+/i, "").trim();
}

/** The invoice and credit note numbers in an invoice email's subject (as the Hub writes them). */
export function numbersInSubject(subject: string): string[] {
  const s = originalSubject(subject);
  const out: string[] = [];
  const re = /\b(?:invoices?|credit notes?)\s+(.+?)(?=\s+and\s+credit notes?\b|\s+from\b|$)/gi;
  for (const m of s.matchAll(re)) for (const n of m[1].split(/\s*,\s*|\s+and\s+/)) { const t = n.trim(); if (/^[A-Z0-9][A-Z0-9\-\/]*$/i.test(t)) out.push(t); }
  return [...new Set(out)];
}

/** A short reason from the bounce's text: the address that failed and why, where it says. */
export function bounceReason(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  const addr = t.match(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}/i)?.[0] ?? null;
  const why = t.match(/(couldn'?t be (delivered|found)[^.]*\.|wasn'?t found[^.]*\.|address (couldn'?t|could not) be found[^.]*\.|mailbox (is )?(full|unavailable)[^.]*\.|does not exist[^.]*\.|user unknown[^.]*\.|recipient (address )?rejected[^.]*\.|quota[^.]*\.|blocked[^.]*\.|5\.\d\.\d+[^.]*\.)/i)?.[0] ?? null;
  return [addr ? `To ${addr}` : null, why ? why.trim() : "The email couldn't be delivered."].filter(Boolean).join(": ").slice(0, 300);
}

type Db = {
  companyInvoice: { findMany: (a: object) => Promise<{ id: number; number: string | null; party: string; entityId: number | null }[]>; updateMany: (a: object) => Promise<unknown> };
  invoiceHistory: { createMany: (a: object) => Promise<unknown> };
};

/** Marks the invoices a bounce is about (emailed from the Hub in the 30 days before it, not already
 *  marked) and notes it in their history. Takes the database so tests can run it. */
export async function markBounced(db: Db, x: { subject: string; text: string; receivedAt: Date }) {
  const numbers = numbersInSubject(x.subject);
  if (!numbers.length) return { invs: [], note: "" };
  const invs = await db.companyInvoice.findMany({
    where: { type: "sales", number: { in: numbers }, sentAt: { not: null, lte: x.receivedAt, gte: new Date(x.receivedAt.getTime() - 30 * 864e5) }, bouncedAt: null },
    select: { id: true, number: true, party: true, entityId: true },
  });
  const note = bounceReason(x.text);
  if (!invs.length) return { invs, note };
  await db.companyInvoice.updateMany({ where: { id: { in: invs.map(i => i.id) } }, data: { bouncedAt: x.receivedAt, bounceNote: note } });
  await db.invoiceHistory.createMany({ data: invs.map(i => ({ invoiceId: i.id, action: "bounced", byId: null, detail: `The email didn't arrive. ${note}`.slice(0, 500), changes: null })) });
  return { invs, note };
}
