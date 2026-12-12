// Send the remittance emails Finance has checked (6 Dec 2026), one per supplier, from finance@ when
// that mailbox is set. POST { emails: [{ key, to, subject, body }], again? }. Only once the run is paid.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { sendEmail } from "@/lib/mail";
import { textToHtml } from "@/lib/moneyOwed";
import { loadRun } from "@/lib/paymentRuns";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Addresses the Hub already has for a supplier: their record, and where their invoices were emailed from. */
async function knownAddresses(invoiceIds: number[], supplierId: number | null) {
  const [sup, mails] = await Promise.all([
    supplierId ? prisma.supplier.findUnique({ where: { id: supplierId }, select: { email: true } }) : Promise.resolve(null),
    prisma.emailedInvoice.findMany({ where: { OR: [{ companyInvoiceId: { in: invoiceIds } }, ...(supplierId ? [{ companyInvoice: { supplierId } }] : [])] }, select: { fromAddress: true }, take: 50 }),
  ]);
  return [sup?.email ?? null, ...mails.map(m => m.fromAddress)].flatMap(x => (x ? x.split(/[,;]/).map(s => s.trim()) : []));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const run = Number.isInteger(id) && id > 0 ? await loadRun(id) : null;
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (run.status !== "paid") return NextResponse.json({ error: "Mark the run paid before sending remittances" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const list = (Array.isArray(b.emails) ? b.emails : []) as Record<string, unknown>[];
  if (!list.length) return NextResponse.json({ error: "Tick the remittances to send" }, { status: 400 });
  const jobs: { group: (typeof run.groups)[number]; to: string[]; subject: string; body: string }[] = [];
  for (const e of list) {
    const group = run.groups.find(g => g.key === e.key);
    if (!group) return NextResponse.json({ error: "One of those suppliers isn't on this run" }, { status: 400 });
    if (group.remittance.sentAt && b.again !== true) return NextResponse.json({ error: `${group.party}'s remittance has already gone` }, { status: 409 });
    const to = (typeof e.to === "string" ? e.to : "").split(/[,;]/).map(s => s.trim()).filter(Boolean);
    if (!to.length || to.length > 5 || !to.every(t => EMAIL.test(t))) return NextResponse.json({ error: `Put in ${group.party}'s email address` }, { status: 400 });
    // Only to addresses we already have for them, or others at the same company (13 Dec 2026): a remittance
    // says what we paid and where, which is what an invoice fraudster wants to see
    const known = [group.email, ...(await knownAddresses(group.lines.map(l => l.invoiceId), group.supplierId))].filter((x): x is string => !!x).map(x => x.toLowerCase());
    const domains = new Set(known.map(k => k.split("@")[1]));
    const stray = to.find(t => !known.includes(t.toLowerCase()) && !domains.has(t.toLowerCase().split("@")[1]));
    if (stray) return NextResponse.json({ error: `${stray} isn't an address we have for ${group.party}. To send there, change their email on their supplier record first.` }, { status: 400 });
    const subject = typeof e.subject === "string" ? e.subject.trim().slice(0, 300) : "";
    const body = typeof e.body === "string" ? e.body.trim().slice(0, 10000) : "";
    if (!subject || !body) return NextResponse.json({ error: `${group.party}'s email needs a subject and a message` }, { status: 400 });
    jobs.push({ group, to, subject, body });
  }

  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { email: true } });
  const sent: string[] = [], failed: { party: string; error: string }[] = [];
  for (const j of jobs) {
    try {
      for (const addr of j.to) {
        const mail = { to: addr, subject: j.subject, html: textToHtml(j.body), fromName: `${run.company} accounts` };
        if (finance) {
          try { await sendEmail({ ...mail, from: finance }); }
          catch { await sendEmail({ ...mail, replyTo: finance }); }
        } else {
          await sendEmail({ ...mail, replyTo: me?.email ?? undefined });
        }
      }
      await prisma.paymentRunItem.updateMany({ where: { runId: run.id, invoiceId: { in: j.group.lines.map(l => l.invoiceId) } }, data: { remittanceSentAt: new Date(), remittanceTo: j.to.join(", ").slice(0, 500) } });
      sent.push(j.group.party);
    } catch (e) {
      failed.push({ party: j.group.party, error: e instanceof Error ? e.message.slice(0, 200) : "email isn't set up" });
    }
  }
  return NextResponse.json({ sent, failed, run: await loadRun(run.id) }, { status: failed.length && !sent.length ? 502 : 200 });
}
