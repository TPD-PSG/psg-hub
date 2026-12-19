// A client's statement of account (6 Dec 2026), Finance only.
//   GET ?mode=open                         what's still owed, aged
//   GET ?mode=activity&start=…&end=…       everything in the period with a running balance
//   Both return what the PDF prints and the email for Finance to check.
//   POST sends what Finance checked, with the PDF the browser drew, from finance@ when that mailbox is
//   set, and logs it. Nothing is sent without someone pressing Send.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { statementData } from "@/lib/aged";
import { activity, openItems, statementEmail } from "@/lib/agedCore";
import { textToHtml } from "@/lib/moneyOwed";
import { sendEmail } from "@/lib/mail";
import { invoiceEmailHtml } from "@/lib/invoiceEmail";
import { signatureFor } from "@/lib/financeSignature";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_PDF = 6 * 1024 * 1024;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Ctx = { params: Promise<{ clientId: string }> };
const idOf = async (p: Ctx["params"]) => { const n = Number((await p).clientId); return Number.isInteger(n) && n > 0 ? n : 0; };

/** The period for a full-activity statement: the dates given, else the last three months. */
function period(start: unknown, end: unknown, today: Date): { start: Date; end: Date } | { error: string } {
  const todayDay = new Date(today.toISOString().slice(0, 10));
  const e = typeof end === "string" && DAY.test(end) ? new Date(end) : todayDay;
  const s = typeof start === "string" && DAY.test(start) ? new Date(start) : new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() - 2, 1));
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return { error: "Those dates don't look right" };
  if (s > e) return { error: "The start has to be before the end" };
  if (e.getTime() - s.getTime() > 3 * 366 * 86400e3) return { error: "A statement can cover up to three years" };
  return { start: s, end: e };
}

async function build(clientId: number, mode: "open" | "activity", start: unknown, end: unknown, userId: number) {
  const d = await statementData(clientId);
  if (!d) return { error: "Not found", status: 404 } as const;
  const today = new Date();
  const open = openItems(d.items, today);
  const overdue = Math.round((open.total - open.bands.not_due) * 100) / 100;
  let act: ReturnType<typeof activity> | null = null, per: { start: Date; end: Date } | null = null;
  if (mode === "activity") {
    const p = period(start, end, today);
    if ("error" in p) return { error: p.error, status: 400 } as const;
    per = p; act = activity(d.items, p.start, p.end);
  }
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const email = statementEmail({ client: d.client.name, company: d.from.name, signOff: me?.name ?? "Accounts", mode, total: act ? act.closing : open.total, overdue, to: per?.end });
  return { d, open, overdue, act, per, email, today } as const;
}

const iso = (x: Date | null) => x?.toISOString() ?? null;

export async function GET(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const q = req.nextUrl.searchParams;
  const mode = q.get("mode") === "activity" ? "activity" : "open";
  const b = await build(await idOf(params), mode, q.get("start"), q.get("end"), who.userId);
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: b.status });
  const { d, open, overdue, act, per, email, today } = b;
  const last = await prisma.statementSent.findFirst({ where: { clientId: d.client.id }, orderBy: { at: "desc" }, select: { at: true, sentTo: true, mode: true, by: { select: { name: true } } } });
  return NextResponse.json({
    mode, date: today.toISOString(), client: d.client, from: d.from,
    bank: d.bank && (d.bank.accountNumber || d.bank.iban) ? d.bank : null,
    open: { total: open.total, bands: open.bands, overdue, lines: open.lines.map(l => ({ ...l, date: iso(l.date), due: iso(l.due) })) },
    activity: act && per ? {
      start: iso(per.start), end: iso(per.end), opening: act.opening, closing: act.closing, debits: act.debits, credits: act.credits,
      lines: act.lines.map(l => ({ ...l, date: iso(l.date) })),
    } : null,
    email: { to: d.client.email ?? "", subject: email.subject, body: email.body, from: process.env.FINANCE_INVOICES_MAILBOX?.trim() || null },
    lastSent: last ? { at: last.at.toISOString(), to: last.sentTo, mode: last.mode, by: last.by?.name ?? null } : null,
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const mode = body.mode === "activity" ? "activity" : "open";
  const b = await build(await idOf(params), mode, body.start, body.end, who.userId);
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: b.status });
  const to = (typeof body.to === "string" ? body.to : "").split(/[,;]/).map(s => s.trim()).filter(Boolean);
  const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 300) : "";
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 10000) : "";
  if (!to.length || to.length > 5 || !to.every(t => EMAIL.test(t))) return NextResponse.json({ error: "Put in the email address to send it to (up to 5, separated by commas)" }, { status: 400 });
  if (!subject || !text) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const pdf = typeof body.pdf === "string" ? body.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  const bytes = pdf ? Buffer.from(pdf, "base64") : null;
  if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF || bytes.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "The PDF didn't come through: try again" }, { status: 400 });

  const { d, open, act, per } = b;
  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const day = londonToday();
  const name = `${d.from.shortName ? `${d.from.shortName} ` : ""}Statement ${day} - ${d.client.name}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
  const attachments = [{ name, contentType: "application/pdf", base64: bytes.toString("base64") }];
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { email: true } });
  const sig = await signatureFor(d.from.entityId); // PSG's or TWS's Finance signature (18 Dec 2026)
  const html = invoiceEmailHtml(textToHtml(text), finance, sig.brand, sig.legal);
  let sentFrom = "the Hub";
  try {
    for (const addr of to) {
      if (finance) {
        try { await sendEmail({ keep: { kind: "statement", refs: [`client:${d.client.id}`], byId: who.userId }, to: addr, subject, html, attachments, from: finance, fromName: `${d.from.name} accounts` }); sentFrom = finance; }
        catch { await sendEmail({ keep: { kind: "statement", refs: [`client:${d.client.id}`], byId: who.userId }, to: addr, subject, html, attachments, fromName: `${d.from.name} accounts`, replyTo: finance }); }
      } else {
        await sendEmail({ keep: { kind: "statement", refs: [`client:${d.client.id}`], byId: who.userId }, to: addr, subject, html, attachments, fromName: `${d.from.name} accounts`, replyTo: me?.email ?? undefined });
      }
    }
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email isn't set up"}` }, { status: 502 });
  }
  await prisma.statementSent.create({
    data: {
      clientId: d.client.id, mode, periodStart: per?.start ?? null, periodEnd: per?.end ?? null,
      balance: act ? act.closing : open.total, sentTo: to.join(", ").slice(0, 500), byId: who.userId,
    },
  });
  return NextResponse.json({ sentFrom, sentTo: to }, { status: 201 });
}
