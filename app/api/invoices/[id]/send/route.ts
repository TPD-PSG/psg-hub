// Emails a sales invoice or credit note to the client with its PDF (6 Dec 2026). GET drafts the
// email; POST sends what Finance checked, from finance@ when that mailbox is set (so it's in its Sent
// Items). It must have its number first; the browser draws the PDF and sends it here. Nothing is sent
// without someone pressing Send.
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { textToHtml } from "@/lib/moneyOwed";
import { sendEmail } from "@/lib/mail";
import { fmtDate, fmtMoney } from "@/lib/format";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_PDF = 6 * 1024 * 1024;

async function load(id: number) {
  return prisma.companyInvoice.findUnique({
    where: { id },
    select: {
      id: true, type: true, kind: true, number: true, status: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, dueDate: true, sentAt: true,
      client: { select: { billingEmail: true } }, entity: { select: { name: true, shortName: true } }, creditFor: { select: { number: true } },
    },
  });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load(Number((await params).id));
  if (!inv || inv.type !== "sales") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
  const company = inv.entity?.name ?? "Production Solutions Group";
  const credit = inv.kind === "credit";
  const what = credit ? `credit note ${inv.number ?? ""}`.trim() : `invoice ${inv.number ?? ""}`.trim();
  const gross = fmtMoney(inv.netAmount + inv.vatAmount);
  // Part paid already: say what's left
  const left = Math.round((inv.netAmount + inv.vatAmount - inv.paidAmount) * 100) / 100;
  const amount = !credit && inv.paidAmount > 0 && left > 0 ? `${gross}, of which ${fmtMoney(left)} is left to pay` : gross;
  const subject = `${credit ? "Credit note" : "Invoice"} ${inv.number ?? ""} from ${company}`.replace(/\s+/g, " ");
  const body = [
    `Hello,`,
    ``,
    credit
      ? `Please find attached ${what} for ${gross}${inv.creditFor?.number ? `, against invoice ${inv.creditFor.number}` : ""}.`
      : `Please find attached ${what} for ${amount}${inv.dueDate ? `, due by ${fmtDate(inv.dueDate.toISOString())}` : ""}. Our bank details are on the invoice.`,
    ``,
    `Any questions, just reply to this email.`,
    ``,
    `Kind regards,`,
    me?.name ?? "Accounts",
    `${company}`,
  ].join("\n");
  return NextResponse.json({ to: inv.client?.billingEmail ?? "", subject, body, from: process.env.FINANCE_INVOICES_MAILBOX?.trim() || null, sentAt: inv.sentAt });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load(Number((await params).id));
  if (!inv || inv.type !== "sales") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void, so it can't be sent" }, { status: 409 });
  if (!inv.number) return NextResponse.json({ error: "Give it its number first" }, { status: 400 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const to = (typeof b.to === "string" ? b.to : "").split(/[,;]/).map(s => s.trim()).filter(Boolean);
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 300) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 10000) : "";
  if (!to.length || to.length > 5 || !to.every(t => EMAIL.test(t))) return NextResponse.json({ error: "Put in the email address to send it to (up to 5, separated by commas)" }, { status: 400 });
  if (!subject || !body) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const pdf = typeof b.pdf === "string" ? b.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  const bytes = pdf ? Buffer.from(pdf, "base64") : null;
  if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF || bytes.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "The PDF didn't come through: try again" }, { status: 400 });

  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const company = inv.entity?.name ?? "Production Solutions Group";
  // Named like the Sage ones: "PSG INV3145 - Hackney Empire Trading Limited.pdf"
  const name = `${inv.entity?.shortName ? `${inv.entity.shortName} ` : ""}${inv.kind === "credit" ? "CN" : "INV"}${inv.number} - ${inv.party}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
  const attachments = [{ name, contentType: "application/pdf", base64: bytes.toString("base64") }];
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { email: true } });
  let sentFrom = "the Hub";
  try {
    for (const addr of to) {
      if (finance) {
        try { await sendEmail({ to: addr, subject, html: textToHtml(body), attachments, from: finance, fromName: `${company} accounts` }); sentFrom = finance; }
        catch { await sendEmail({ to: addr, subject, html: textToHtml(body), attachments, fromName: `${company} accounts`, replyTo: finance }); }
      } else {
        await sendEmail({ to: addr, subject, html: textToHtml(body), attachments, fromName: `${company} accounts`, replyTo: me?.email ?? undefined });
      }
    }
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email isn't set up"}` }, { status: 502 });
  }
  await prisma.companyInvoice.update({
    where: { id: inv.id },
    data: { sentAt: new Date(), sentTo: to.join(", ").slice(0, 500), ...(inv.status === "draft" ? { status: "sent" } : {}) },
  });
  await logInvoice(inv.id, "sent", who.userId, { detail: `Emailed to ${to.join(", ")}${sentFrom ? ` from ${sentFrom}` : ""}` });
  return NextResponse.json({ sentFrom, sentTo: to }, { status: 201 });
}
