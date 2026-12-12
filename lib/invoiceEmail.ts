// The email that goes with sales invoices (12 Dec 2026, Toby): short, like Finance's own, with the
// Finance email signature underneath (added as it's sent, so it isn't in the box Finance edit).
//   Good morning,
//   Please see attached invoices 3140 and 3144 for payment.
//   Thank you.

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "Good morning" before noon in London, else "Good afternoon". */
export function greeting(now: Date = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h < 12 ? "Good morning" : "Good afternoon";
}

/** "3140", "3140 and 3144", "3140, 3141 and 3144". */
export function andList(xs: string[]) {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

type Doc = { number: string | null; credit: boolean };

/** The subject and message for one or more invoices (and credit notes) to the same client. */
export function invoiceEmail(docs: Doc[], company: string, now: Date = new Date()) {
  const inv = docs.filter(d => !d.credit).map(d => d.number ?? "").filter(Boolean);
  const cn = docs.filter(d => d.credit).map(d => d.number ?? "").filter(Boolean);
  const parts: string[] = [];
  if (inv.length) parts.push(`invoice${inv.length === 1 ? "" : "s"} ${andList(inv)}`);
  if (cn.length) parts.push(`credit note${cn.length === 1 ? "" : "s"} ${andList(cn)}`);
  const what = parts.join(" and ");
  const subject = `${inv.length ? `Invoice${inv.length === 1 ? "" : "s"} ${andList(inv)}` : `Credit note${cn.length === 1 ? "" : "s"} ${andList(cn)}`}${inv.length && cn.length ? ` and credit note${cn.length === 1 ? "" : "s"} ${andList(cn)}` : ""} from ${company}`;
  const body = [`${greeting(now)},`, ``, `Please see attached ${what}${inv.length ? " for payment" : ""}.`, ``, `Thank you.`].join("\n");
  return { subject, body };
}

const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";

/** Finance's email signature, as in Outlook: Kind regards, Finance, the PSG logo, phone, email, website and the notice. */
export function financeSignatureHtml(financeEmail?: string | null) {
  const email = financeEmail || "finance@production-solutions.group";
  const a = (href: string, text: string) => `<a href="${esc(href)}" style="color:#1d4ed8">${esc(text)}</a>`;
  return [
    `<p style="margin:16px 0 0">Kind regards,</p>`,
    `<p style="margin:12px 0 4px;font-size:18px;font-weight:bold">Finance</p>`,
    `<img src="${ORIGIN()}/email/psg-logo.png" alt="Production Solutions Group" width="210" height="135" style="display:block;border:0;margin:4px 0">`,
    `<p style="margin:6px 0 0">O: ${a("tel:+442046000109", "+44 (0) 20 4600 0109 ext. 3")}<br>E: ${a(`mailto:${email}`, email)}<br>W: ${a("https://www.production-solutions.group", "www.production-solutions.group")}</p>`,
    `<p style="margin:6px 0 0;font-size:11px;color:#555">This e-mail and any files transmitted with it are confidential and legally privileged. This e-mail is intended to be read only by the addressee.<br>`
      + `If you are not the intended recipient, you are notified that any review, dissemination or copying of this e-mail is prohibited and that privilege has not been waived.<br>`
      + `If you have received this e-mail in error, please notify the sender by replying by e-mail and then delete the e-mail.<br>`
      + `Production Solutions Group respects the work life balance of its staff. If this email has been sent out of normal working hours, there is no expectation for you to provide an immediate response.</p>`,
  ].join("");
}

/** The whole email: the message (already HTML) and the signature, in Aptos like Finance's Outlook (12 Dec 2026). */
export function invoiceEmailHtml(messageHtml: string, financeEmail?: string | null) {
  return `<div style="font-family:Aptos,'Aptos Display',Calibri,Arial,sans-serif;font-size:11pt;color:#000">${messageHtml}${financeSignatureHtml(financeEmail)}</div>`;
}
