// Marketing stage 2e (6 Dec 2026): leads. Rules shared by the routes, the enquiries-inbox reader and
// the page, kept free of the database so tests can check them. A lead comes from the website's
// enquiry form, an emailed enquiry or someone typing it in; it waits as "new" until someone presses
// "Add to BD" (a BD deal at Lead stage, with the lead's source) or "Not a lead".

export const LEAD_SOURCES = [
  { key: "website", label: "Website form" },
  { key: "email", label: "Enquiries inbox" },
  { key: "manual", label: "Typed in" },
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number]["key"];
export const isLeadSource = (v: unknown): v is LeadSource => LEAD_SOURCES.some(s => s.key === v);
export const sourceLabel = (k: string) => LEAD_SOURCES.find(s => s.key === k)?.label ?? k;

export const LEAD_STATUSES = ["new", "added", "dismissed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

const clean = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
const cleanText = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type LeadInput = {
  name: string; organisation: string | null; email: string | null; phone: string | null; message: string | null;
  channel: string | null; page: string | null; campaignId: number | null;
};

/** A lead's fields from a form or the page. A name, and an email or phone to reply to. */
export function leadInput(b: Record<string, unknown>): { lead: LeadInput } | { error: string } {
  const name = clean(b.name, 120);
  if (!name) return { error: "Who is it from? A name is needed" };
  const email = clean(b.email, 200)?.toLowerCase() ?? null;
  if (email && !EMAIL.test(email)) return { error: "That email address doesn't look right" };
  const phone = clean(b.phone, 40);
  if (!email && !phone) return { error: "Add an email or phone number to reply to" };
  const cid = Number(b.campaignId);
  return {
    lead: {
      name, email, phone,
      organisation: clean(b.organisation ?? b.company, 160),
      message: cleanText(b.message ?? b.enquiry, 5000),
      channel: clean(b.channel ?? b.utm_source, 60),
      page: clean(b.page, 300),
      campaignId: Number.isInteger(cid) && cid > 0 ? cid : null,
    },
  };
}

/** A website form post that's probably a bot: the hidden "website" field filled in, or sent too fast. */
export function looksLikeBot(b: Record<string, unknown>, now = Date.now()) {
  if (typeof b.website === "string" && b.website.trim()) return true; // honeypot: people never see it
  const t = Number(b.startedAt);
  return Number.isFinite(t) && t > 0 && now - t < 2000;
}

/** Where a lead came from, as one line for the BD deal's source: "Marketing · Website form · LinkedIn · Spring hires". */
export function leadSourceLine(l: { source: string; channel?: string | null; campaign?: { name: string } | null }) {
  return ["Marketing", sourceLabel(l.source), l.channel, l.campaign?.name].filter(Boolean).join(" · ").slice(0, 190);
}

/** The BD deal's title and description for a lead. */
export function dealFrom(l: { name: string; organisation?: string | null; email?: string | null; phone?: string | null; message?: string | null; page?: string | null; brand?: { name: string } | null }) {
  const who = l.organisation ? `${l.organisation} (${l.name})` : l.name;
  const contact = [l.email, l.phone].filter(Boolean).join(" · ");
  const description = [
    l.message,
    contact ? `Contact: ${l.name}${contact ? ` · ${contact}` : ""}` : null,
    l.page ? `Sent from ${l.page}` : null,
  ].filter(Boolean).join("\n\n");
  return { title: `Enquiry: ${who}`.slice(0, 160), description: description || null };
}

/** Leads by source for the page: counts in a period, in the order sources are listed. */
export function bySource(leads: { source: string; status: string }[]) {
  return LEAD_SOURCES.map(s => {
    const mine = leads.filter(l => l.source === s.key);
    return { source: s.key, label: s.label, total: mine.length, added: mine.filter(l => l.status === "added").length };
  });
}

/** An emailed enquiry as a lead: the sender's name and address, the subject and the start of the text. */
export function leadFromEmail(m: { subject?: string | null; from?: { emailAddress?: { name?: string | null; address?: string | null } } | null; bodyPreview?: string | null }) {
  const address = (m.from?.emailAddress?.address ?? "").trim().toLowerCase();
  const name = (m.from?.emailAddress?.name ?? "").trim() || address.split("@")[0] || "Unknown";
  const message = [m.subject?.trim(), m.bodyPreview?.trim()].filter(Boolean).join("\n\n");
  return leadInput({ name, email: address || null, message, channel: "Email" });
}
