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

// Finance's email signatures (18 Dec 2026, Toby's new Outlook signatures, "PSG email signatures_5"): PSG's in
// navy, TWS's in charcoal with "A Production Solutions Group company". The logos (copies of the signature's, in
// public/email/sig-*.png) are attached inside the email as it's sent (lib/mailInline), so Outlook shows them
// without "Download pictures"; the Hub's own address is the fallback.
const IMG = `${(process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "")}/email`;
const NOTICE = "This email and any attachments are confidential and intended only for the addressee. If you have received it in error, please tell the sender by replying, then delete it. Any review, copying or sharing of it by anyone else is not allowed. Production Solutions Group respects the work-life balance of its staff. If this email arrives outside normal working hours, there is no expectation of an immediate reply.";
export const PSG_LEGAL = "Production Solutions Group Limited. Registered in England and Wales, company no. 15942797. Registered office: Unit 2, Cockshute Industrial Estate, Stoke on Trent, ST4 7AW.";
export type SignatureBrand = "psg" | "tws";
const F = "font-family:Montserrat,Arial,Helvetica,sans-serif";

/**
 * Finance's signature as in Outlook: "Kind regards," then the signature block. brand picks PSG's or TWS's;
 * legal is the company's registered name, number and office line (PSG's by default; TWS's from its company
 * record, left out if the Hub doesn't have it).
 */
export function financeSignatureHtml(financeEmail?: string | null, brand: SignatureBrand = "psg", legal?: string | null) {
  const tws = brand === "tws";
  const ink = tws ? "#1F1F1F" : "#000C3B", key = tws ? "#1F1F1F" : "#001B7F", rule = tws ? "#D6D3CF" : "#C9D2F0", soft = tws ? "#5C5C5C" : "#4A5480";
  const email = tws ? "twsfinance@workshop-stoke.co.uk" : financeEmail || "finance@production-solutions.group";
  const site = tws ? ["https://www.workshop-stoke.co.uk", "workshop-stoke.co.uk"] : ["https://www.production-solutions.group", "production-solutions.group"];
  const logo = tws
    ? `<img src="${IMG}/sig-tws-logo.png" alt="The Workshop Stoke" width="100" height="42" style="display:block;border:0;width:100px;height:42px">`
    : `<img src="${IMG}/sig-psg-logo-navy.png" alt="Production Solutions Group" width="79" height="52" style="display:block;border:0;width:79px;height:52px">`;
  const h = tws ? 48 : 52;
  const line = (k: string, href: string, text: string) => `<span style="color:${key};font-weight:bold">${k}</span>&nbsp;&nbsp;<a href="${esc(href)}" style="color:${ink};text-decoration:none">${esc(text)}</a>`;
  const also = tws
    ? `<tr><td style="padding:12px 0 0 0;${F};font-size:10px;line-height:14px;letter-spacing:2px;font-weight:bold;color:#001B7F">A PRODUCTION SOLUTIONS GROUP COMPANY</td></tr>`
    : `<tr><td style="padding:12px 0 0 0"><table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse"><tr><td valign="middle" style="padding:0 10px 0 0;${F};font-size:11px;color:${soft}">Also from PSG:</td><td valign="middle" style="padding:0 12px 0 0"><a href="https://www.workshop-stoke.co.uk" title="The Workshop Stoke" style="text-decoration:none"><img src="${IMG}/sig-tws-logo-small.png" alt="The Workshop Stoke" width="45" height="22" style="display:block;border:0;width:45px;height:22px"></a></td><td valign="middle" style="padding:0 0 0 12px;border-left:1px solid ${rule}"><a href="https://production-solutions.app" title="PSG Apps" style="text-decoration:none"><img src="${IMG}/sig-psg-apps-small.png" alt="PSG Apps" width="71" height="22" style="display:block;border:0;width:71px;height:22px"></a></td></tr></table></td></tr>`;
  const legalLine = (legal === undefined ? (tws ? null : PSG_LEGAL) : legal)?.trim();
  return `<p style="margin:16px 0 12px">Kind regards,</p>`
    + `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;${F};color:${ink};width:100%;max-width:600px">`
    + `<tr><td style="padding:0 0 8px 0;${F}"><span style="font-size:15px;font-weight:bold;color:${ink}">Finance</span></td></tr>`
    + `<tr><td style="border-top:2px solid ${tws ? "#1F1F1F" : "#001B7F"};padding:10px 0 0 0"><table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse"><tr>`
    + `<td valign="middle" height="${h}" style="padding:0 16px 8px 0;height:${h}px">${logo}</td>`
    + `<td valign="middle" height="${h}" style="height:${h}px;border-left:1px solid ${rule};padding:0 0 8px 14px;${F};font-size:12px;line-height:16px;color:${ink};white-space:nowrap">`
    + `${line("O", "tel:+442073629000", "+44 (0)20 7362 9000")}<br>${line("E", `mailto:${email}`, email)}<br>${line("W", site[0], site[1])}</td></tr></table></td></tr>`
    + also
    + `<tr><td style="padding:10px 0 0 0;${F};font-size:9px;line-height:13px;color:${soft}">${legalLine ? `${esc(legalLine)}<br><br>` : ""}${NOTICE}</td></tr>`
    + `</table>`;
}

/** The whole email: the message (already HTML) and the signature, in Montserrat like the new Outlook signatures (18 Dec 2026). */
export function invoiceEmailHtml(messageHtml: string, financeEmail?: string | null, brand: SignatureBrand = "psg", legal?: string | null) {
  return `<div style="font-family:Montserrat,Arial,Helvetica,sans-serif;font-size:12pt;color:#000">${messageHtml}${financeSignatureHtml(financeEmail, brand, legal)}</div>`;
}
