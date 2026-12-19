// Sending a hire quote to the client from the phone (stage 7d, 10 Dec 2026): the same PDF the website
// downloads (lib/hirePdf), made on the server, emailed with a short note, and kept as a sent quote version
// (as "Mark as sent" does on the website). Replies go to whoever sent it. Check first: the phone shows
// who it goes to, the totals and anything short before it's sent.
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { HIRE_INCLUDE, hireOut } from "@/lib/rentalHires";
import { saveVersion } from "@/lib/rentalQuoteVersions";
import { hireToQuote, type HireForPdf } from "@/lib/hirePdf";
import { buildQuotePDF, PSG_SALES_BRAND } from "@/lib/quotePdf";
import { sendEmail, mailConfigured } from "@/lib/mail";
import type { LogoAsset } from "@/lib/exports";

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

let logoCache: LogoAsset | undefined;
/** PSG's logo from public/, as the PDF draws it (its size read from the PNG's header) */
async function psgLogo(): Promise<LogoAsset> {
  if (logoCache !== undefined) return logoCache;
  try {
    const buf = await readFile(path.join(process.cwd(), "public", "psg-logo.png"));
    logoCache = { dataUrl: `data:image/png;base64,${buf.toString("base64")}`, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  } catch { logoCache = null; }
  return logoCache;
}

export async function loadQuote(id: number) {
  const h = await prisma.rentalHire.findUnique({ where: { id }, include: HIRE_INCLUDE });
  return h ? hireOut(h) : null;
}
type Quote = NonNullable<Awaited<ReturnType<typeof loadQuote>>>;

export const quoteFileName = (h: { number: string; title: string }) => `${h.number} ${h.title}.pdf`.replace(/[\\/:*?"<>|]/g, "-");

/** The quote's PDF as the website makes it */
export async function quotePdfBytes(h: Quote) {
  const plain = JSON.parse(JSON.stringify(h)) as HireForPdf; // dates as the browser has them
  return Buffer.from(buildQuotePDF(hireToQuote(plain), await psgLogo(), PSG_SALES_BRAND).output("arraybuffer"));
}

export const quoteSubject = (h: { number: string; title: string; kind?: string | null }) => `${h.kind === "crew" ? "Crew quote" : "Hire quote"} ${h.number}: ${h.title}`;

export function quoteEmailHtml(h: Quote, message: string | null, sender: { name: string | null; email: string | null }) {
  const first = (h.clientName ?? "").split(/\s+/)[0];
  const t = h.totals as { net: number; gross: number };
  const lines = (message ?? "").split(/\n+/).map(s => s.trim()).filter(Boolean);
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
    <p>Hi${first ? ` ${esc(first)}` : ""},</p>
    ${lines.length ? lines.map(l => `<p>${esc(l)}</p>`).join("") : `<p>Here is our quote for <strong>${esc(h.title)}</strong>, attached as a PDF.</p>`}
    <p>Total <strong>${gbp(t.net)}</strong> plus VAT (${gbp(t.gross)} with VAT).${h.validUntil ? ` Valid until ${new Date(h.validUntil).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.` : ""}</p>
    <p>Reply to this email with any questions, or to confirm.</p>
    <p style="color:#5f626a;font-size:12px">${sender.name ? `${esc(sender.name)}, ` : ""}PSG Rentals &amp; Crew, Production Solutions Group</p></div>`;
}

/** What the phone checks before sending */
export function quoteCheck(h: Quote, to: string | null) {
  const t = h.totals as { net: number; gross: number };
  return {
    to, subject: quoteSubject(h), net: t.net, gross: t.gross, validUntil: h.validUntil,
    lines: h.lines.length, charges: h.charges.length,
    shortages: h.shortages, lastSent: h.versions.find(v => v.sentAt) ?? null, changedSinceSent: h.quoteChanged,
    mailOn: mailConfigured(),
  };
}

/** Email it and keep it as a sent version */
export async function sendQuote(h: Quote, to: string, message: string | null, sender: { id: number; name: string | null; email: string | null }) {
  const pdf = await quotePdfBytes(h);
  await sendEmail({
    keep: { kind: "hire-quote", refs: [`hire:${h.id}`], byId: sender.id },
    to, subject: quoteSubject(h), html: quoteEmailHtml(h, message, sender), fromName: sender.name ? `${sender.name} (PSG)` : "PSG Rentals & Crew",
    ...(sender.email ? { replyTo: sender.email } : {}),
    attachments: [{ name: quoteFileName(h), contentType: "application/pdf", base64: pdf.toString("base64") }],
  });
  const v = await saveVersion(h.id, sender.id, { sent: true, note: `Emailed to ${to} from the phone app`.slice(0, 200) });
  return v?.number ?? null;
}
