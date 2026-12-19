// Money owed: a reminder email. GET drafts it (firmer the more it's been chased); POST sends what Finance
// checked and edited, from finance@ when that mailbox is set (so it's in its Sent Items), and logs it.
// Nothing is ever sent without someone pressing Send.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { moneyOwed } from "@/lib/moneyOwedData";
import { parseOwedKey, reminderDraft, textToHtml } from "@/lib/moneyOwed";
import { sendEmail } from "@/lib/mail";
import { invoiceEmailHtml } from "@/lib/invoiceEmail";
import { signatureFor } from "@/lib/financeSignature";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function rowFor(key: unknown) {
  const k = parseOwedKey(key);
  if (!k) return null;
  return (await moneyOwed()).find(r => r.key === `${k.kind}:${k.id}`) ?? null;
}

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const row = await rowFor(req.nextUrl.searchParams.get("key"));
  if (!row) return NextResponse.json({ error: "Not found, or already paid" }, { status: 404 });
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
  const d = reminderDraft({
    party: row.party, reference: row.reference, description: row.description, gross: row.gross, due: row.due ? new Date(row.due) : null,
    daysOver: row.daysOver, emailsSent: row.emailsSent, company: row.entity?.name ?? "Production Solutions Group", signOff: me?.name ?? "Accounts",
  });
  return NextResponse.json({ to: row.email ?? "", ...d, from: process.env.FINANCE_INVOICES_MAILBOX?.trim() || null });
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const row = await rowFor(b.key);
  if (!row) return NextResponse.json({ error: "Not found, or already paid" }, { status: 404 });
  const list = (typeof b.to === "string" ? b.to : "").split(/[,;]/).map(s => s.trim()).filter(Boolean); // several, like invoices (12 Dec 2026)
  const to = list.join(", ");
  const subject = typeof b.subject === "string" ? b.subject.trim() : "";
  const body = typeof b.body === "string" ? b.body.trim() : "";
  if (!list.length || list.length > 5 || !list.every(t => EMAIL.test(t))) return NextResponse.json({ error: "Put in the email address to send it to (up to 5, separated by commas)" }, { status: 400 });
  if (!subject || !body) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { email: true } });
  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const company = row.entity?.name ?? "Production Solutions Group";
  const sig = await signatureFor(row.entity?.id); // PSG's or TWS's Finance signature (18 Dec 2026)
  const html = invoiceEmailHtml(textToHtml(body), finance, sig.brand, sig.legal);
  let sentFrom = "the Hub";
  try {
    if (finance) {
      for (const addr of list) {
        try { await sendEmail({ keep: { kind: "reminder", refs: [String(row.key)], byId: who.userId }, to: addr, subject, html, from: finance, fromName: `${company} accounts` }); sentFrom = finance; }
        catch { await sendEmail({ keep: { kind: "reminder", refs: [String(row.key)], byId: who.userId }, to: addr, subject, html, fromName: `${company} accounts`, replyTo: finance }); }
      }
    } else {
      for (const addr of list) await sendEmail({ keep: { kind: "reminder", refs: [String(row.key)], byId: who.userId }, to: addr, subject, html, fromName: `${company} accounts`, replyTo: me?.email ?? undefined });
    }
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email isn't set up"}` }, { status: 502 });
  }
  const chase = await prisma.moneyChase.create({ data: { key: row.key, kind: "email", text: `Reminder emailed: "${subject}"`.slice(0, 2000), emailedTo: to, byId: who.userId } });
  return NextResponse.json({ chase, sentFrom }, { status: 201 });
}
