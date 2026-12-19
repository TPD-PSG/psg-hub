// Several sales invoices to the same client in one email (12 Dec 2026, Toby): "Please see attached
// invoices 3140 and 3144 for payment." GET ?ids=1,2 drafts it; POST sends what Finance checked, with
// every PDF attached (the browser draws them), from finance@ when that mailbox is set. Each must have
// its number first. Nothing is sent without someone pressing Send.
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

const MAX_PDF = 6 * 1024 * 1024, MAX_ALL = 18 * 1024 * 1024;

const idsOf = (v: unknown) => [...new Set((Array.isArray(v) ? v : String(v ?? "").split(",")).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 20);

async function load(ids: number[]) {
  const rows = await prisma.companyInvoice.findMany({
    where: { id: { in: ids } }, orderBy: { number: "asc" },
    select: { id: true, type: true, kind: true, number: true, status: true, party: true, clientId: true, client: { select: { billingEmail: true, contacts: { where: { billing: true }, select: { billing: true, email: true }, orderBy: { id: "asc" } } } }, entityId: true, entity: { select: { name: true, shortName: true } } },
  });
  if (rows.length !== ids.length || rows.some(r => r.type !== "sales")) return { error: "Not found", status: 404 } as const;
  if (rows.some(r => r.status === "void")) return { error: "One of them is void, so it can't be sent", status: 409 } as const;
  const key = (r: (typeof rows)[number]) => (r.clientId ? `c${r.clientId}` : `p${r.party.trim().toLowerCase()}`);
  if (new Set(rows.map(key)).size > 1) return { error: "They're for different clients: send each client's on their own", status: 400 } as const;
  return { rows } as const;
}

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const l = await load(idsOf(req.nextUrl.searchParams.get("ids")));
  if ("error" in l) return NextResponse.json({ error: l.error }, { status: l.status });
  const company = l.rows[0].entity?.name ?? "Production Solutions Group";
  const { subject, body } = invoiceEmail(l.rows.map(r => ({ number: r.number, credit: r.kind === "credit" })), company);
  const { rechargePct, sheets } = await expenseSheetsFor(l.rows.map(r => r.id));
  return NextResponse.json({ to: billingTo(l.rows[0].client?.billingEmail, l.rows[0].client?.contacts) ?? "", subject, body, from: process.env.FINANCE_INVOICES_MAILBOX?.trim() || null, rechargePct, sheets, ccSuggest: await pmSuggestions(l.rows.map(r => r.id)) });
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const ids = idsOf(b.ids);
  if (ids.length < 2) return NextResponse.json({ error: "Pick two or more invoices" }, { status: 400 });
  const l = await load(ids);
  if ("error" in l) return NextResponse.json({ error: l.error }, { status: l.status });
  if (l.rows.some(r => !r.number)) return NextResponse.json({ error: "Give them all their numbers first" }, { status: 400 });
  const to = addressList(b.to, "To", true);
  if (!Array.isArray(to)) return NextResponse.json({ error: to.error }, { status: 400 });
  const cc = addressList(b.cc, "CC", false); // e.g. the job's PM, only when Finance add them
  if (!Array.isArray(cc)) return NextResponse.json({ error: cc.error }, { status: 400 });
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 300) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 10000) : "";
  if (!subject || !body) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const pdfs = (b.pdfs && typeof b.pdfs === "object" ? b.pdfs : {}) as Record<string, unknown>;
  const attachments = [];
  let total = 0;
  for (const r of l.rows) {
    const raw = typeof pdfs[r.id] === "string" ? (pdfs[r.id] as string).replace(/^data:application\/pdf;[^,]*,/, "") : "";
    const bytes = raw ? Buffer.from(raw, "base64") : null;
    if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF || bytes.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: `The PDF for ${r.number} didn't come through: try again` }, { status: 400 });
    total += bytes.length;
    // Named like the Sage ones: "PSG INV3145 - Hackney Empire Trading Limited.pdf"
    const name = `${r.entity?.shortName ? `${r.entity.shortName} ` : ""}${r.kind === "credit" ? "CN" : "INV"}${r.number} - ${r.party}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
    attachments.push({ name, contentType: "application/pdf", base64: bytes.toString("base64") });
  }
  const sheets = sheetAttachments(b.sheets);
  if ("error" in sheets) return NextResponse.json({ error: sheets.error }, { status: 400 });
  attachments.push(...sheets);
  total += sheets.reduce((s, x) => s + x.base64.length * 0.75, 0);
  if (total > MAX_ALL) return NextResponse.json({ error: "Those PDFs are too big for one email: send them in smaller groups" }, { status: 400 });

  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  const company = l.rows[0].entity?.name ?? "Production Solutions Group";
  const sig = await signatureFor(l.rows[0].entityId); // PSG's or TWS's new signature (18 Dec 2026)
  const html = invoiceEmailHtml(textToHtml(body), finance, sig.brand, sig.legal);
  let sentFrom = "the Hub";
  try {
    sentFrom = await sendInvoiceEmail({ to, cc, subject, html, attachments, company, userId: who.userId, refs: [...l.rows.map(r => `invoice:${r.id}`), ...new Set(l.rows.filter(r => r.clientId).map(r => `client:${r.clientId}`))] });
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email isn't set up"}` }, { status: 502 });
  }
  const others = (id: number) => l.rows.filter(r => r.id !== id).map(r => r.number).join(", ");
  for (const r of l.rows) {
    await prisma.companyInvoice.update({ where: { id: r.id }, data: { sentAt: new Date(), sentTo: to.join(", ").slice(0, 500), sentCc: cc.join(", ").slice(0, 500) || null, bouncedAt: null, bounceNote: null, changedSinceSentAt: null, ...(r.status === "draft" ? { status: "sent" } : {}) } });
    await logInvoice(r.id, "sent", who.userId, { detail: `Emailed to ${to.join(", ")}${cc.length ? `, copied to ${cc.join(", ")}` : ""} from ${sentFrom}, together with ${others(r.id)}` });
  }
  return NextResponse.json({ sentFrom, sentTo: to }, { status: 201 });
}
