// Branded emails to applicants (13 Dec 2026): every email from recruitment@ (the thank-you on
// applying, stage emails, interviews, offers, references, the new starter form) wears its
// company's look. PSG: the Hub's navy with the white PSG logo. TWS: the workshop's warm paper
// ground, charcoal ink and timber-brass rule with the TWS logo. Table-based with inline styles
// and bgcolor so Outlook shows it as designed; the logos are attached to the email by sendEmail
// (lib/mailInline.ts swaps any /email/psg-white.png or /email/tws-logo.png link for an attachment).
// Alias-free for tests.

export type RecBrand = "PSG" | "TWS";

/** The Hub's own address, where the email logos live. */
export const hubOrigin = () => (process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "https://hub.production-solutions.group").replace(/\/+$/, "");

/** Which company's look: by code if known, else by the company's name. */
export const brandFor = (codeOrName: string): RecBrand => /^tws$|workshop/i.test(codeOrName.trim()) ? "TWS" : "PSG";

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain text to paragraphs, with web links made clickable. */
export function bodyToHtml(text: string, linkColour: string): string {
  return text.trim().split(/\n\s*\n/).map(p => {
    const html = esc(p).replace(/\n/g, "<br>").replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g, url => `<a href="${url}" style="color:${linkColour};font-weight:700;word-break:break-all">${url}</a>`);
    return `<p style="margin:0 0 14px">${html}</p>`;
  }).join("");
}

const LOOK = {
  PSG: {
    page: "#000C3B", card: "#070B33", border: "#22307A", top: "#000C3B", rule: "#2B3BA8", ink: "#FFFFFF", body: "#D9DEF3",
    label: "#F2C46B", link: "#C9D2F0", foot: "#A3AED6", logo: "psg-white.png", logoW: 64, logoH: 39, logoAlt: "Production Solutions Group",
    address: "Production Solutions Group Limited · Unit 2, Cockshute Industrial Estate, Stoke on Trent, ST4 7AW", scheme: "dark",
  },
  TWS: {
    page: "#F5F2EC", card: "#FFFFFF", border: "#DDD6CA", top: "#F5F2EC", rule: "#C49A6C", ink: "#24272B", body: "#24272B",
    label: "#7A5530", link: "#7A5530", foot: "#5B5F66", logo: "tws-logo.png", logoW: 118, logoH: 48, logoAlt: "TWS – The Workshop Stoke",
    address: "The Workshop Stoke Limited · Unit 2, Cockshute Industrial Estate, Stoke on Trent, ST4 7AW", scheme: "light",
  },
} as const;

export type ApplicantEmail = { brand: RecBrand; company: string; origin: string; title: string; body: string };

/** The whole email: logo band, a small company label, the message, and the company's address. */
export function applicantEmailHtml(o: ApplicantEmail): string {
  const c = LOOK[o.brand];
  const FONT = "Montserrat,Arial,Helvetica,sans-serif";
  const used = new Set<string>();
  const bg = (col: string) => { used.add(col); return `class="bg${col.slice(1)}" bgcolor="${col}" style="background-color:${col};background-image:linear-gradient(${col},${col})`; };
  const origin = o.origin.replace(/\/+$/, "");
  const body = `<body ${bg(c.page)};margin:0;padding:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${bg(c.page)}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:100%">
<tr><td ${bg(c.card)};border:1px solid ${c.border};border-top:4px solid ${c.rule}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td ${bg(c.top)};padding:18px 28px;border-bottom:1px solid ${c.border}"><img src="${origin}/email/${c.logo}" width="${c.logoW}" height="${c.logoH}" alt="${esc(c.logoAlt)}" style="display:block;border:0"></td></tr>
<tr><td style="padding:24px 28px 0;font-family:${FONT};font-size:11px;letter-spacing:2.5px;font-weight:700;color:${c.label}">${esc(o.company.toUpperCase())} · CAREERS</td></tr>
<tr><td style="padding:12px 28px 14px;font-family:${FONT};font-size:14px;line-height:1.6;color:${c.body}">${bodyToHtml(o.body, c.link)}</td></tr>
</table></td></tr>
<tr><td style="padding:16px 4px 0;font-family:${FONT};font-size:11px;line-height:1.6;color:${c.foot}">${esc(c.address)}<br>You're getting this because you applied for a job with us. Reply to this email with any questions.</td></tr>
</table></td></tr></table></body></html>`;
  const pin = [...used].map(col => `.bg${col.slice(1)}{background-color:${col} !important;background-image:linear-gradient(${col},${col}) !important}`).join("");
  const schemeMeta = c.scheme === "dark" ? `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark;supported-color-schemes:light dark}${pin}@media (prefers-color-scheme: dark){${pin}}</style>` : `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><style>${pin}</style>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${schemeMeta}<title>${esc(o.title)}</title></head>
${body}`;
}
