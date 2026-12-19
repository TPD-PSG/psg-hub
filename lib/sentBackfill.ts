// Sent documents from before copies were kept (19 Dec 2026, Toby: "nothing is in there" → fill it in). Made
// from the Hub's own records of what went: each invoice's "sent" history line (with the invoice PDF made from
// the invoice as it is now), each statement sent and each reminder emailed (no file: what was owed then isn't
// kept), and each remittance copy rebuilt from its run. All marked rebuilt; sourceKey keeps each one to once.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { loadFile, saveFile } from "@/lib/storage";
import { invoiceForPdf } from "@/lib/salesInvoices";
import { buildInvoicePDF } from "@/lib/salesInvoicePdf";
import { invoiceEmail, invoiceEmailHtml } from "@/lib/invoiceEmail";
import { textToHtml } from "@/lib/moneyOwed";
import { signatureFor } from "@/lib/financeSignature";
import type { LogoAsset } from "@/lib/exports";

/** Copies are kept from when this went live: anything before it is filled in from the records. */
export const KEPT_FROM = new Date("2026-12-19T04:20:00Z");

const png = (buf: Buffer | null): LogoAsset => (buf && buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47
  ? { dataUrl: `data:image/png;base64,${buf.toString("base64")}`, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null);
let fontCache: { regular: string; bold: string } | null = null;
async function fonts() {
  if (!fontCache) {
    const f = (n: string) => readFile(path.join(process.cwd(), "public", "fonts", n)).then(b => b.toString("base64"));
    fontCache = { regular: await f("DejaVuSans.ttf"), bold: await f("DejaVuSans-Bold.ttf") };
  }
  return fontCache;
}

/** "Emailed to a@x, b@y, copied to c@z from finance@..." → the addresses */
export function parseSentDetail(detail: string | null) {
  const m = /^Emailed to (.+?)(?:, copied to (.+?))?(?: from (.+))?$/.exec(detail ?? "");
  return m ? { to: m[1], cc: m[2] ?? null, from: m[3] ?? null } : null;
}

async function invoicePdf(id: number) {
  const d = await invoiceForPdf(id);
  if (!d) return null;
  let logo: LogoAsset = null;
  if (!d.from.own) logo = png(await readFile(path.join(process.cwd(), "public", "psg-logo.png")).catch(() => null));
  else if (d.from.logoUrl) {
    const e = await prisma.companyInvoice.findUnique({ where: { id }, select: { entity: { select: { logoKey: true, logoData: true, logoMime: true } } } });
    if (e?.entity?.logoMime === "image/png") logo = png(await loadFile(e.entity.logoKey, e.entity.logoData).catch(() => null));
  }
  return Buffer.from(buildInvoicePDF(d, logo, await fonts()).output("arraybuffer"));
}

async function add(sourceKey: string, data: { kind: string; refs: string[]; subject: string; html: string; sentTo: string; cc?: string | null; fromAddr?: string | null; byId?: number | null; sentAt: Date }, file?: { name: string; mime: string; buf: Buffer } | { name: string; mime: string; size: number; fileKey: string | null; fileData: string | null }) {
  if (await prisma.sentDocument.findUnique({ where: { sourceKey }, select: { id: true } })) return false;
  const doc = await prisma.sentDocument.create({ data: { ...data, refs: `,${[...new Set(data.refs)].join(",")},`, subject: data.subject.slice(0, 500), sentTo: data.sentTo.slice(0, 1000), rebuilt: true, sourceKey } });
  if (file && "buf" in file) {
    const saved = await saveFile("sent", file.name, file.buf, file.mime);
    await prisma.sentAttachment.create({ data: { docId: doc.id, name: file.name, mime: file.mime, size: file.buf.length, fileKey: saved.key, fileData: saved.base64 } });
  } else if (file) {
    await prisma.sentAttachment.create({ data: { docId: doc.id, name: file.name, mime: file.mime, size: file.size, fileKey: file.fileKey, fileData: file.fileData } });
  }
  return true;
}

const note = (what: string) => `<p style="font-family:Arial,sans-serif;color:#5f626a;font-size:13px;border-left:3px solid #f59e0b;padding-left:8px">Filled in afterwards from the Hub's records: this went before the Hub kept copies, so this isn't the email itself. ${what}</p>`;

export async function backfillSent() {
  const out = { invoices: 0, statements: 0, reminders: 0, remittances: 0, failed: 0 };
  const finance = process.env.FINANCE_INVOICES_MAILBOX?.trim() || null;
  // Invoices: every "sent" line in their history
  const sends = await prisma.invoiceHistory.findMany({
    where: { action: "sent", at: { lt: KEPT_FROM }, invoice: { type: "sales" } },
    select: { id: true, at: true, detail: true, byId: true, invoice: { select: { id: true, number: true, kind: true, party: true, clientId: true, sentTo: true, sentCc: true, entityId: true, entity: { select: { name: true, shortName: true } } } } },
    orderBy: { id: "asc" },
  });
  for (const s of sends) {
    try {
      const inv = s.invoice, who = parseSentDetail(s.detail);
      const company = inv.entity?.name ?? "Production Solutions Group";
      const { subject, body } = invoiceEmail([{ number: inv.number, credit: inv.kind === "credit" }], company);
      const sig = await signatureFor(inv.entityId);
      const buf = await invoicePdf(inv.id);
      const name = `${inv.entity?.shortName ? `${inv.entity.shortName} ` : ""}${inv.kind === "credit" ? "CN" : "INV"}${inv.number} - ${inv.party}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
      if (await add(`invoice-history:${s.id}`, {
        kind: "invoice", refs: [`invoice:${inv.id}`, ...(inv.clientId ? [`client:${inv.clientId}`] : [])], subject,
        html: note("The PDF is made from the invoice as it is now, and the message is the usual wording; any crew expenses sheets sent with it aren't here.") + invoiceEmailHtml(textToHtml(body), finance, sig.brand, sig.legal),
        sentTo: who?.to ?? inv.sentTo ?? "", cc: who ? who.cc : inv.sentCc, fromAddr: who?.from ?? null, byId: s.byId, sentAt: s.at,
      }, buf ? { name, mime: "application/pdf", buf } : undefined)) out.invoices++;
    } catch (e) { out.failed++; console.error("[sent backfill] invoice", e instanceof Error ? e.message : e); }
  }
  // Statements
  for (const st of await prisma.statementSent.findMany({ where: { at: { lt: KEPT_FROM } }, select: { id: true, clientId: true, mode: true, balance: true, sentTo: true, byId: true, at: true, client: { select: { name: true } } } })) {
    try {
      if (await add(`statement:${st.id}`, {
        kind: "statement", refs: [`client:${st.clientId}`], subject: `Statement of account: ${st.client.name}`,
        html: note(`It was a statement of ${st.mode === "activity" ? "account activity" : "what was owed"}, showing £${st.balance.toFixed(2)}. Its PDF wasn't kept and can't be made again as it was.`),
        sentTo: st.sentTo, byId: st.byId, sentAt: st.at,
      })) out.statements++;
    } catch (e) { out.failed++; console.error("[sent backfill] statement", e instanceof Error ? e.message : e); }
  }
  // Payment reminders
  for (const c of await prisma.moneyChase.findMany({ where: { kind: "email", at: { lt: KEPT_FROM } }, select: { id: true, key: true, text: true, emailedTo: true, byId: true, at: true } })) {
    try {
      const subject = /^Reminder emailed: "([\s\S]*)"$/.exec(c.text)?.[1] ?? "Payment reminder";
      if (await add(`reminder:${c.id}`, { kind: "reminder", refs: [c.key], subject, html: note("Only its subject was kept, not the message."), sentTo: c.emailedTo ?? "", byId: c.byId, sentAt: c.at })) out.reminders++;
    } catch (e) { out.failed++; console.error("[sent backfill] reminder", e instanceof Error ? e.message : e); }
  }
  // Remittances: the copies already kept on their runs
  for (const r of await prisma.remittanceCopy.findMany({ where: { sentAt: { lt: KEPT_FROM } }, select: { id: true, runId: true, subject: true, body: true, sentTo: true, sentById: true, sentAt: true, fileName: true, fileKey: true, fileData: true, rebuilt: true } })) {
    try {
      const size = r.fileData ? Buffer.from(r.fileData, "base64").length : 0;
      if (await add(`remittance:${r.id}`, {
        kind: "remittance", refs: [`payrun:${r.runId}`], subject: r.subject,
        html: note(r.rebuilt ? "The PDF was made again from the payment run." : "The PDF is the one that was attached.") + textToHtml(r.body),
        sentTo: r.sentTo, byId: r.sentById, sentAt: r.sentAt,
      }, { name: r.fileName, mime: "application/pdf", size, fileKey: r.fileKey, fileData: r.fileData })) out.remittances++;
    } catch (e) { out.failed++; console.error("[sent backfill] remittance", e instanceof Error ? e.message : e); }
  }
  return out;
}
