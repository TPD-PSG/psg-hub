// Emails a sales invoice or credit note to the client with its PDF (6 Dec 2026). GET drafts the
// email; POST sends what Finance checked, from finance@ when that mailbox is set (so it's in its Sent
// Items). It must have its number first; the browser draws the PDF and sends it here. Nothing is sent
// without someone pressing Send.
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { textToHtml } from "@/lib/moneyOwed";
import { addressList, pmSuggestions, sendInvoiceEmail } from "@/lib/invoiceSend";
import { invoiceEmail, invoiceEmailHtml } from "@/lib/invoiceEmail";
import { signatureFor } from "@/lib/financeSignature";
import { expenseSheetsFor, sheetAttachments } from "@/lib/invoiceExpenseSheets";
import { billingTo } from "@/lib/clients";

const MAX_PDF = 6 * 1024 * 1024;

async function load(id: number) {
  return prisma.companyInvoice.findUnique({
    where: { id },
    select: {
      id: true, type: true, kind: true, number: true, status: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, dueDate: true, sentAt: true, entityId: true,
      client: { select: { billingEmail: true, contacts: { where: { billing: true }, select: { billing: true, email: true }, orderBy: { id: "asc" } } } }, entity: { select: { name: true, shortName: true } }, creditFor: { select: { number: true } },
    },
  });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load(Number((await params).id));
  if (!inv || inv.type !== "sales") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const company = inv.entity?.name ?? "Production Solutions Group";
  // Short, like Finance's own emails; the Finance signature goes under it as it's sent (12 Dec 2026)
  const { subject, body } = invoiceEmail([{ number: inv.number, credit: inv.kind === "credit" }], company);
  // Its crew expenses sheets go with it (12 Dec 2026): the browser draws them
  const { rechargePct, sheets } = await expenseSheetsFor([inv.id]);
  return NextResponse.json({ to: billingTo(inv.client?.billingEmail, inv.client?.contacts) ?? "", subject, body, from: process.env.FINANCE_INVOICES_MAILBOX?.trim() || null, sentAt: inv.sentAt, rechargePct, sheets, ccSuggest: await pmSuggestions([inv.id]) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load(Number((await params).id));
  if (!inv || inv.type !== "sales") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void, so it can't be sent" }, { status: 409 });
  if (!inv.number) return NextResponse.json({ error: "Give it its number first" }, { status: 400 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const to = addressList(b.to, "To", true);
  if (!Array.isArray(to)) return NextResponse.json({ error: to.error }, { status: 400 });
  const cc = addressList(b.cc, "CC", false); // e.g. the job's PM, only when Finance add them
  if (!Array.isArray(cc)) return NextResponse.json({ error: cc.error }, { status: 400 });
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 300) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 10000) : "";
  if (!subject || !body) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const pdf = typeof b.pdf === "string" ? b.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  const bytes = pdf ? Buffer.from(pdf, "base64") : null;
  if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF || bytes.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "The PDF didn't come through: try again" }, { status: 400 });

  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const company = inv.entity?.name ?? "Production Solutions Group";
  // Named like the Sage ones: "PSG INV3145 - Hackney Empire Trading Limited.pdf"
  const name = `${inv.entity?.shortName ? `${inv.entity.shortName} ` : ""}${inv.kind === "credit" ? "CN" : "INV"}${inv.number} - ${inv.party}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
  const sheets = sheetAttachments(b.sheets);
  if ("error" in sheets) return NextResponse.json({ error: sheets.error }, { status: 400 });
  const attachments = [{ name, contentType: "application/pdf", base64: bytes.toString("base64") }, ...sheets];
  let sentFrom = "the Hub";
  const sig = await signatureFor(inv.entityId); // PSG's or TWS's new signature (18 Dec 2026)
  const html = invoiceEmailHtml(textToHtml(body), finance, sig.brand, sig.legal);
  try {
    sentFrom = await sendInvoiceEmail({ to, cc, subject, html, attachments, company, userId: who.userId, refs: [`invoice:${inv.id}`] });
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email isn't set up"}` }, { status: 502 });
  }
  await prisma.companyInvoice.update({
    where: { id: inv.id },
    data: { sentAt: new Date(), sentTo: to.join(", ").slice(0, 500), sentCc: cc.join(", ").slice(0, 500) || null, bouncedAt: null, bounceNote: null, changedSinceSentAt: null, ...(inv.status === "draft" ? { status: "sent" } : {}) },
  });
  await logInvoice(inv.id, "sent", who.userId, { detail: `Emailed to ${to.join(", ")}${cc.length ? `, copied to ${cc.join(", ")}` : ""} from ${sentFrom}` });
  return NextResponse.json({ sentFrom, sentTo: to }, { status: 201 });
}
