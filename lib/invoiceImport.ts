// Emailed invoices (5 Dec 2026): read the invoice mailboxes and put each invoice in the waiting list.
// For each switched-on mailbox: unread inbox emails with attachments; every PDF or photo is stored,
// read (supplier, number, PO, dates, amounts) and saved as an EmailedInvoice to be checked. The email
// then moves to a "Hub imported" folder. An email with nothing to read is marked read and left in the
// inbox. Nothing is ever filed from here: a person with Finance does that. Runs in batches of ~40s.
import { prisma } from "@/lib/prisma";
import { graphAppToken } from "@/lib/mail";
import { saveFile, removeFile } from "@/lib/storage";
import { readInvoiceFacts } from "@/lib/invoiceMatch";
import { cleanLines } from "@/lib/invoiceExpensesCore";
import { ClaudeOutputError } from "@/lib/claude";
import { toDate } from "@/lib/parse";
import { isInvoiceAttachment, mailboxesOn, mimeOf, normPo, type MailboxKey } from "./invoiceInbox.ts";
import { isBounce } from "./invoiceBounce.ts";
import { recordBounce } from "@/lib/invoiceBounces";

const G = "https://graph.microsoft.com/v1.0";
const FOLDER = "Hub imported";
const BUDGET_MS = 40_000;

type Msg = { id: string; subject?: string; bodyPreview?: string; from?: { emailAddress?: { address?: string; name?: string } }; receivedDateTime?: string; hasAttachments?: boolean };
type Att = { id: string; name?: string; contentType?: string; size?: number; isInline?: boolean };
export type ImportResult = { mailbox: MailboxKey; read: number; added: number; skipped: number; failed: number; deferred: number; bounced?: number; error?: string };

async function g<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path.startsWith("http") ? path : `${G}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(`Graph ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

async function folderId(token: string, box: string) {
  const u = encodeURIComponent(box);
  const found = await g<{ value: { id: string }[] }>(token, `/users/${u}/mailFolders?$filter=displayName eq '${FOLDER}'&$select=id`);
  if (found.value[0]) return found.value[0].id;
  return (await g<{ id: string }>(token, `/users/${u}/mailFolders`, { method: "POST", body: JSON.stringify({ displayName: FOLDER }) })).id;
}

/** Run the import over every switched-on mailbox. Returns what happened in each. */
export async function importEmailedInvoices(started = Date.now()): Promise<ImportResult[]> {
  const boxes = mailboxesOn(process.env);
  if (!boxes.length) return [];
  const token = await graphAppToken();
  const out: ImportResult[] = [];
  for (const box of boxes) {
    const r: ImportResult = { mailbox: box.key, read: 0, added: 0, skipped: 0, failed: 0, deferred: 0 };
    out.push(r);
    try {
      const u = encodeURIComponent(box.address);
      const list = await g<{ value: Msg[] }>(token, `/users/${u}/mailFolders/inbox/messages?$filter=isRead eq false&$top=20&$orderby=receivedDateTime asc&$select=id,subject,bodyPreview,from,receivedDateTime,hasAttachments`);
      let moveTo: string | null = null;
      for (const m of list.value) {
        if (Date.now() - started > BUDGET_MS) { r.deferred++; continue; }
        r.read++;
        // A sales invoice email that bounced (12 Dec 2026): mark the invoice, leave the bounce in the inbox
        if (box.key === "finance" && isBounce({ subject: m.subject, fromAddress: m.from?.emailAddress?.address, fromName: m.from?.emailAddress?.name })) {
          r.bounced = (r.bounced ?? 0) + await recordBounce({ subject: m.subject ?? "", text: m.bodyPreview ?? "", receivedAt: m.receivedDateTime ? new Date(m.receivedDateTime) : new Date() });
          await g(token, `/users/${u}/messages/${m.id}`, { method: "PATCH", body: JSON.stringify({ isRead: true }) });
          r.skipped++;
          continue;
        }
        const atts = m.hasAttachments
          ? (await g<{ value: Att[] }>(token, `/users/${u}/messages/${m.id}/attachments?$select=id,name,contentType,size,isInline`)).value.filter(isInvoiceAttachment)
          : [];
        if (!atts.length) {
          // Nothing to read: leave it in the inbox for a person, but don't look at it every 15 minutes
          await g(token, `/users/${u}/messages/${m.id}`, { method: "PATCH", body: JSON.stringify({ isRead: true }) });
          r.skipped++;
          continue;
        }
        let ok = true;
        for (const a of atts) {
          const name = (a.name ?? "invoice").slice(0, 200);
          if (await prisma.emailedInvoice.findUnique({ where: { messageId_attachmentName: { messageId: m.id, attachmentName: name } }, select: { id: true } })) continue;
          let stored: { key: string | null; base64: string | null } | null = null;
          try {
            const res = await fetch(`${G}/users/${u}/messages/${m.id}/attachments/${a.id}/$value`, { headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) throw new Error(`Graph ${res.status}`);
            const buf = Buffer.from(await res.arrayBuffer());
            stored = await saveFile("emailed-invoices", name, buf, mimeOf(a));
            await addInvoiceFile({
              mailbox: box.key, messageId: m.id, name, buf, mime: mimeOf(a), stored, subject: m.subject ?? null,
              fromAddress: m.from?.emailAddress?.address ?? null, fromName: m.from?.emailAddress?.name ?? null,
              receivedAt: m.receivedDateTime ? new Date(m.receivedDateTime) : new Date(),
            });
            r.added++;
          } catch (e) {
            ok = false; r.failed++;
            if (stored?.key) await removeFile(stored.key);
            console.error(`[invoice-import] ${box.key}: ${name}:`, e instanceof Error ? e.message : e);
          }
        }
        // Every invoice in it is in the Hub: move the email out of the inbox. A failure leaves it to try again.
        if (ok) {
          moveTo ??= await folderId(token, box.address);
          await g(token, `/users/${u}/messages/${m.id}/move`, { method: "POST", body: JSON.stringify({ destinationId: moveTo }) });
        }
      }
    } catch (e) {
      r.error = e instanceof Error ? e.message.slice(0, 200) : "Couldn't read the mailbox";
    }
  }
  return out;
}

/**
 * Reads one stored invoice file (AI: supplier, number, PO, dates, amounts) and puts it on the waiting
 * list. Used by the mailbox import and by Finance's Upload invoice button (10 Dec 2026).
 */
export async function addInvoiceFile(x: {
  mailbox: MailboxKey; messageId: string; name: string; buf: Buffer; mime: string; stored: { key: string | null; base64: string | null };
  subject: string | null; fromAddress: string | null; fromName: string | null; receivedAt: Date;
}) {
  let facts = null, readError: string | null = null;
  if (process.env.ANTHROPIC_API_KEY) {
    // Freelancers' invoices (project.invoices@) also have their expense lines read (11 Dec 2026)
    try { facts = await readInvoiceFacts({ base64: x.buf.toString("base64"), mime: x.mime }, { withExpenses: x.mailbox === "project" }); }
    catch (e) { readError = e instanceof ClaudeOutputError ? e.message : "Couldn't read it: fill in the details"; }
  } else readError = "Not read (reading isn't set up): fill in the details";
  if (facts && facts.gross == null && facts.net == null && !facts.invoiceNumber) readError = "Doesn't look like an invoice (no number or total found): check it";
  return prisma.emailedInvoice.create({
    data: {
      mailbox: x.mailbox, messageId: x.messageId, attachmentName: x.name, subject: x.subject?.slice(0, 300) ?? null,
      fromAddress: x.fromAddress, fromName: x.fromName, receivedAt: x.receivedAt,
      name: x.name, mime: x.mime, size: x.buf.length, file: x.stored.base64 ?? "", fileKey: x.stored.key,
      supplier: facts?.supplier ?? x.fromName ?? null, invoiceNumber: facts?.invoiceNumber ?? null,
      poNumber: facts?.poNumber ? normPo(facts.poNumber) : normPo(x.subject?.match(/PO[\s\-_#:]*20\d\d[\s\-_/]*\d{1,6}/i)?.[0]),
      issueDate: toDate(facts?.issueDate) ?? null, dueDate: toDate(facts?.dueDate) ?? null,
      net: facts?.net ?? null, vat: facts?.vat ?? null, gross: facts?.gross ?? null, summary: facts?.summary ?? null, readError,
      expenseLines: facts && x.mailbox === "project" ? JSON.stringify(cleanLines(facts.expenses)) : null,
    },
    select: { id: true },
  });
}

export const importSummary = (rs: ImportResult[]) => rs.map(r => `${r.mailbox}: ${r.error ? `failed (${r.error})` : `${r.added} added${r.bounced ? `, ${r.bounced} invoice email${r.bounced === 1 ? "" : "s"} bounced` : ""}${r.skipped ? `, ${r.skipped} with no invoice` : ""}${r.failed ? `, ${r.failed} couldn't be saved` : ""}${r.deferred ? `, ${r.deferred} left for the next run` : ""}`}`).join(" · ");
