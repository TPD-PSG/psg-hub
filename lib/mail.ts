// Send email via Microsoft Graph API (application permissions, Mail.Send)

import { inlineImages } from "./mailInline.ts";

/** contentId: shown inside the email (an <img src="cid:…">) rather than as a file to open. */
export type MailAttachment = { name: string; contentType: string; base64: string; contentId?: string };

/** True when the Hub can send email (the Graph app's settings are present). */
export const mailConfigured = () => !!(process.env.AZURE_TENANT_ID && process.env.AZURE_CLIENT_ID && process.env.AZURE_CLIENT_SECRET);

let cached: { key: string; token: string; until: number } | null = null;
async function graphToken(tenantId: string, clientId: string, clientSecret: string): Promise<string> {
  const key = `${tenantId}|${clientId}`;
  if (cached && cached.key === key && cached.until > Date.now()) return cached.token;
  const tokenRes = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  if (!tokenRes.ok) throw new Error(`Failed to get Graph token: ${await tokenRes.text()}`);
  const j = await tokenRes.json();
  cached = { key, token: j.access_token, until: Date.now() + Math.max(0, (Number(j.expires_in) || 3600) - 60) * 1000 };
  return j.access_token;
}

/** A Graph token for the Hub's app (also used to read the invoice mailboxes). Throws when it isn't set up. */
export async function graphAppToken(): Promise<string> {
  const { AZURE_TENANT_ID: t, AZURE_CLIENT_ID: c, AZURE_CLIENT_SECRET: s } = process.env;
  if (!t || !c || !s) throw new Error("Microsoft 365 isn't set up (AZURE_* variables)");
  return graphToken(t, c, s);
}

/** Send an email through the Hub's Microsoft 365 app. Normally from the no-reply address; `from` sends as
 *  another mailbox (e.g. finance@, kept in its Sent Items), `replyTo` points replies elsewhere. */
/** `keep` (19 Dec 2026): a copy of what went is kept (lib/sentDocuments.ts) for every email with a document
 *  attached, and for any tagged with `keep`; `keep: false` never keeps one (tests to staff). */
export async function sendEmail({ to, cc, bcc, subject, html, attachments, from, fromName, replyTo, keep }: { to: string | string[]; cc?: string[]; bcc?: string[]; subject: string; html: string; attachments?: MailAttachment[]; from?: string; fromName?: string; replyTo?: string; keep?: { kind: string; refs?: string[]; byId?: number | null } | false }) {
  // Several addresses in one email, and copies (12 Dec 2026: invoices CC the PM, BCC finance@)
  const rcpt = (xs: string[] | string | undefined) => (Array.isArray(xs) ? xs : xs ? [xs] : []).filter(Boolean).map(address => ({ emailAddress: { address } }));
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;
  const fromEmail = from ?? process.env.INVITE_FROM_EMAIL ?? "hub-noreply@production-solutions.group";

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error("Microsoft Graph email not configured — set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET");
  }

  // 1. Get an access token (kept until a minute before it runs out, not fetched for every email: round 4 audit)
  const access_token = await graphToken(tenantId, clientId, clientSecret);

  // 2. Send mail, with the PSG/TWS logos attached inside it so they show without "Download pictures"
  const inline = inlineImages(html);
  const all: MailAttachment[] = [...(attachments ?? []), ...inline.attachments];
  const sendRes = await fetch(`https://graph.microsoft.com/v1.0/users/${fromEmail}/sendMail`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        subject,
        body: { contentType: "HTML", content: inline.html },
        toRecipients: rcpt(to),
        ...(cc?.length ? { ccRecipients: rcpt(cc) } : {}),
        ...(bcc?.length ? { bccRecipients: rcpt(bcc) } : {}),
        ...(all.length ? { attachments: all.map(a => ({ "@odata.type": "#microsoft.graph.fileAttachment", name: a.name, contentType: a.contentType, contentBytes: a.base64, ...(a.contentId ? { isInline: true, contentId: a.contentId } : {}) })) } : {}),
        from: { emailAddress: { address: fromEmail, name: fromName ?? "PSG Hub" } },
        ...(replyTo ? { replyTo: [{ emailAddress: { address: replyTo } }] } : {}),
      },
      saveToSentItems: !!from,
    }),
  });

  if (!sendRes.ok) {
    if (sendRes.status === 401) cached = null; // the token was refused: fetch a fresh one next time
    const err = await sendRes.text();
    throw new Error(`Failed to send email via Graph: ${err}`);
  }

  // 3. Keep a copy of what went (19 Dec 2026). Never holds up or breaks a send.
  try {
    const S = await import("./sentDocuments");
    if (S.shouldKeep(keep, attachments)) await S.keepSent({ keep: keep || undefined, to: Array.isArray(to) ? to : [to], cc, from: fromEmail, subject, html, attachments });
  } catch (e) { console.error("[sent copies]", e instanceof Error ? e.message : e); }
}
