// Tenders and bids, stage 4 (4 Dec 2026): the buyer's forms. Pure rules (no database), so tests
// can check them: where each field's value comes from, how it's filled, and the starter forms.
// A field is "Filled from Hub" (company profile), "Attached" (an in-date item in the compliance
// register), "Needs you" (nothing to fill it from, out of date, or a declaration a person must
// make), or "Filled in" once a person has typed or confirmed it.

export const FORM_KINDS = [
  ["sq", "Supplier questionnaire"],
  ["pricing", "Pricing schedule"],
  ["tender", "Form of tender"],
  ["declarations", "Declarations"],
  ["other", "Other form"],
] as const;
export const FORM_KIND_LABEL: Record<string, string> = Object.fromEntries(FORM_KINDS);
export const isFormKind = (k: unknown): k is string => typeof k === "string" && FORM_KINDS.some(([x]) => x === k);

export const FIELD_STATUS_LABEL: Record<string, string> = { hub: "Filled from Hub", attached: "Attached", needs: "Needs you", done: "Filled in" };
export const FIELD_STATUS_TONE: Record<string, "good" | "warn" | undefined> = { hub: "good", attached: "good", needs: "warn", done: undefined };

type ProfileKey = "legalName" | "companyNumber" | "vatNumber" | "icoNumber" | "cdpId" | "registeredAddress" | "tradingAddress" | "website" | "email" | "phone" | "founded" | "employees" | "about" | "turnover";
type Source =
  | { key: string; label: string; group: "Company profile"; profile: ProfileKey }
  | { key: string; label: string; group: "Compliance register"; category: string; match: RegExp }
  | { key: string; label: string; group: "Filled by a person"; person: "manual" | "declaration" };

/** Everything a field can be filled from. Keys are stored on the field, so never rename one. */
export const SOURCES: Source[] = [
  { key: "profile.legalName", label: "Full legal name", group: "Company profile", profile: "legalName" },
  { key: "profile.companyNumber", label: "Company number", group: "Company profile", profile: "companyNumber" },
  { key: "profile.registeredAddress", label: "Registered office", group: "Company profile", profile: "registeredAddress" },
  { key: "profile.tradingAddress", label: "Trading address", group: "Company profile", profile: "tradingAddress" },
  { key: "profile.website", label: "Website", group: "Company profile", profile: "website" },
  { key: "profile.email", label: "Bids email", group: "Company profile", profile: "email" },
  { key: "profile.phone", label: "Phone", group: "Company profile", profile: "phone" },
  { key: "profile.cdpId", label: "Central Digital Platform ID", group: "Company profile", profile: "cdpId" },
  { key: "profile.vatNumber", label: "VAT number", group: "Company profile", profile: "vatNumber" },
  { key: "profile.icoNumber", label: "ICO registration number", group: "Company profile", profile: "icoNumber" },
  { key: "profile.founded", label: "Year founded", group: "Company profile", profile: "founded" },
  { key: "profile.employees", label: "Number of employees", group: "Company profile", profile: "employees" },
  { key: "profile.about", label: "About the company", group: "Company profile", profile: "about" },
  { key: "profile.turnover", label: "Turnover, last 2 years", group: "Company profile", profile: "turnover" },
  { key: "insurance.public_liability", label: "Public liability insurance", group: "Compliance register", category: "insurance", match: /public\s*liab/i },
  { key: "insurance.employers_liability", label: "Employer's liability insurance", group: "Compliance register", category: "insurance", match: /employer/i },
  { key: "insurance.professional_indemnity", label: "Professional indemnity insurance", group: "Compliance register", category: "insurance", match: /professional\s*indemn/i },
  { key: "insurance.product_liability", label: "Product liability insurance", group: "Compliance register", category: "insurance", match: /product\s*liab/i },
  { key: "policy.health_safety", label: "Health and safety policy", group: "Compliance register", category: "policy", match: /health|safety|h\s*&\s*s/i },
  { key: "policy.environment", label: "Environmental or sustainability policy", group: "Compliance register", category: "policy", match: /environment|sustainab|carbon/i },
  { key: "policy.equality", label: "Equality, diversity and inclusion policy", group: "Compliance register", category: "policy", match: /equal|divers|inclusion|\bedi\b/i },
  { key: "policy.modern_slavery", label: "Modern slavery statement", group: "Compliance register", category: "policy", match: /slavery/i },
  { key: "policy.safeguarding", label: "Safeguarding policy", group: "Compliance register", category: "policy", match: /safeguard/i },
  { key: "policy.data_protection", label: "Data protection policy", group: "Compliance register", category: "policy", match: /data\s*protection|gdpr|privacy/i },
  { key: "policy.quality", label: "Quality policy", group: "Compliance register", category: "policy", match: /quality/i },
  { key: "accreditation.hs", label: "Health and safety accreditation (CHAS, SafeContractor, Constructionline)", group: "Compliance register", category: "accreditation", match: /chas|safecontractor|constructionline|ssip|45001/i },
  { key: "accreditation.iso9001", label: "ISO 9001 (quality)", group: "Compliance register", category: "accreditation", match: /9001/ },
  { key: "accreditation.iso14001", label: "ISO 14001 (environment)", group: "Compliance register", category: "accreditation", match: /14001/ },
  { key: "accreditation.iso20121", label: "ISO 20121 (sustainable events)", group: "Compliance register", category: "accreditation", match: /20121/ },
  { key: "manual", label: "Typed in by a person", group: "Filled by a person", person: "manual" },
  { key: "declaration", label: "A declaration a person must make", group: "Filled by a person", person: "declaration" },
];
export const SOURCE_BY_KEY: Record<string, Source> = Object.fromEntries(SOURCES.map(s => [s.key, s]));
export const isSource = (k: unknown): k is string => typeof k === "string" && k in SOURCE_BY_KEY;

export type FillProfile = Partial<Record<Exclude<ProfileKey, "turnover">, string | number | null>> & { turnover?: { year: number; amount: number }[] };
export type FillItem = { id: number; entityId: number | null; category: string; name: string; issuer: string | null; reference: string | null; cover: string | null; expiresAt: Date | string | null; reviewAt: Date | string | null; version: string | null };
export type Fill = { value: string; status: "hub" | "attached" | "needs"; from: string; complianceItemId: number | null };

const ukDay = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const pounds = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/** The register item a source points at: this company's (or the group's), in date first, newest expiry first. */
export function pickItem(src: { category: string; match: RegExp }, items: FillItem[], entityId: number | null, now = new Date()): FillItem | null {
  const fits = items.filter(i => i.category === src.category && src.match.test(`${i.name} ${i.cover ?? ""}`) && (i.entityId === null || entityId === null || i.entityId === entityId));
  const key = (i: FillItem) => i.expiresAt ?? i.reviewAt;
  const live = (i: FillItem) => { const k = key(i); return !k || new Date(k) >= now; };
  return fits.sort((a, b) => {
    if (live(a) !== live(b)) return live(a) ? -1 : 1;
    if ((a.entityId === entityId) !== (b.entityId === entityId)) return a.entityId === entityId ? -1 : 1;
    return new Date(key(b) ?? 0).getTime() - new Date(key(a) ?? 0).getTime();
  })[0] ?? null;
}

/**
 * What the Hub can put in a field from this source. Person sources (typed in, declarations)
 * always need a person: return needs with the current value kept by the caller.
 */
export function resolveSource(key: string, ctx: { profile: FillProfile | null; items: FillItem[]; entityId: number | null }, now = new Date()): Fill {
  const src = SOURCE_BY_KEY[key];
  if (!src || "person" in src) return { value: "", status: "needs", from: src?.person === "declaration" ? "Declaration" : "Typed in", complianceItemId: null };
  if ("profile" in src) {
    if (!ctx.profile) return { value: "", status: "needs", from: "No company profile yet", complianceItemId: null };
    if (src.profile === "turnover") {
      const t = (ctx.profile.turnover ?? []).slice(0, 2);
      if (!t.length) return { value: "", status: "needs", from: "Needs turnover figures", complianceItemId: null };
      return { value: t.map(x => `${pounds(x.amount)} (${x.year})`).join(" · "), status: t.length === 2 ? "hub" : "needs", from: t.length === 2 ? "Company profile" : "Only one year's turnover", complianceItemId: null };
    }
    const v = ctx.profile[src.profile];
    const s = v == null ? "" : String(v).trim();
    return s ? { value: s, status: "hub", from: "Company profile", complianceItemId: null } : { value: "", status: "needs", from: "Not in the company profile", complianceItemId: null };
  }
  const item = pickItem(src, ctx.items, ctx.entityId, now);
  if (!item) return { value: "", status: "needs", from: "Not in the compliance register", complianceItemId: null };
  const date = item.expiresAt ?? item.reviewAt;
  const expired = !!date && new Date(date) < now;
  const when = date ? `${item.expiresAt ? "expires" : "review due"} ${ukDay(date)}` : null;
  const value = [item.cover ?? item.name, item.issuer, item.reference ? `ref ${item.reference}` : null, item.version, when].filter(Boolean).join(" · ");
  return expired
    ? { value, status: "needs", from: item.expiresAt ? "Expired: renew it in the register" : "Review overdue in the register", complianceItemId: item.id }
    : { value, status: "attached", from: "Compliance register", complianceItemId: item.id };
}

/** Where a field's value came from, for the form's "source" column. */
export function sourceLine(f: { source: string; status: string }, fill?: Fill | null): string {
  if (f.status === "done") return f.source === "declaration" ? "Declared by a person" : "Typed in";
  if (fill) return fill.from;
  const s = SOURCE_BY_KEY[f.source];
  return s ? s.group : "Typed in";
}

/** Counts for the tab and the banner. */
export function formProgress(fields: { status: string }[]) {
  const total = fields.length, needs = fields.filter(f => f.status === "needs").length, hub = fields.filter(f => f.status === "hub" || f.status === "attached").length;
  return { total, needs, hub, filled: total - needs, pct: total ? Math.round(((total - needs) / total) * 100) : 0 };
}

// ── Starter forms ─────────────────────────────────────────────────────────────
// Most buyers ask the same supplier questions (the standard questionnaire's shape). Start from
// one of these, then add, remove or relabel fields to match the buyer's own form.

type Starter = { name: string; kind: string; fields: { part: string; label: string; source: string; hint?: string }[] };
const P1 = "Part 1 · About your organisation", P2 = "Part 2 · Insurance and financial standing", P3 = "Part 3 · Policies, accreditations and data", P4 = "Part 4 · Declarations";
export const STARTERS: Record<string, Starter> = {
  sq: {
    name: "Supplier questionnaire", kind: "sq",
    fields: [
      { part: P1, label: "Full legal name", source: "profile.legalName" },
      { part: P1, label: "Company number", source: "profile.companyNumber" },
      { part: P1, label: "Registered office", source: "profile.registeredAddress" },
      { part: P1, label: "Trading address", source: "profile.tradingAddress" },
      { part: P1, label: "Website", source: "profile.website" },
      { part: P1, label: "Main contact email", source: "profile.email" },
      { part: P1, label: "Main contact phone", source: "profile.phone" },
      { part: P1, label: "Central Digital Platform ID", source: "profile.cdpId" },
      { part: P1, label: "VAT number", source: "profile.vatNumber" },
      { part: P1, label: "Year founded", source: "profile.founded" },
      { part: P1, label: "Number of employees", source: "profile.employees" },
      { part: P2, label: "Public liability insurance", source: "insurance.public_liability" },
      { part: P2, label: "Employer's liability insurance", source: "insurance.employers_liability" },
      { part: P2, label: "Professional indemnity insurance", source: "insurance.professional_indemnity" },
      { part: P2, label: "Turnover, last 2 years", source: "profile.turnover" },
      { part: P3, label: "Health and safety policy", source: "policy.health_safety" },
      { part: P3, label: "Health and safety accreditation", source: "accreditation.hs" },
      { part: P3, label: "Environmental policy", source: "policy.environment" },
      { part: P3, label: "Equality, diversity and inclusion policy", source: "policy.equality" },
      { part: P3, label: "Modern slavery statement", source: "policy.modern_slavery" },
      { part: P3, label: "Safeguarding policy", source: "policy.safeguarding" },
      { part: P3, label: "Data protection policy", source: "policy.data_protection" },
      { part: P3, label: "Data protection · ICO registration", source: "profile.icoNumber" },
      { part: P4, label: "Mandatory exclusion grounds", source: "declaration", hint: "Confirm none of the mandatory exclusion grounds apply to us." },
      { part: P4, label: "Discretionary exclusion grounds", source: "declaration", hint: "Confirm none of the discretionary exclusion grounds apply, or explain." },
      { part: P4, label: "Conflicts of interest", source: "declaration", hint: "Declare any conflict of interest, or confirm there is none." },
    ],
  },
  tender: {
    name: "Form of tender", kind: "tender",
    fields: [
      { part: "Bidder", label: "Full legal name", source: "profile.legalName" },
      { part: "Bidder", label: "Registered office", source: "profile.registeredAddress" },
      { part: "Bidder", label: "Company number", source: "profile.companyNumber" },
      { part: "Signed for the bidder", label: "Name of signatory", source: "manual" },
      { part: "Signed for the bidder", label: "Position", source: "manual" },
      { part: "Signed for the bidder", label: "Date", source: "manual" },
      { part: "Declarations", label: "Certificate of non-collusion", source: "declaration", hint: "Confirm the bid was prepared independently, without collusion." },
      { part: "Declarations", label: "Tender is valid for the period stated", source: "declaration" },
    ],
  },
};

/** A field label tidied for matching in the buyer's Word form (case, spaces, punctuation, "*"). */
export const labelKey = (s: string) =>
  s.toLowerCase().replace(/[*:?]/g, "").replace(/[^a-z0-9£&]+/g, " ").trim()
    // Leading numbering ("1.1", "Q3", "a)") isn't part of the label
    .replace(/^(?:(?:q|part|section)?\s?\d+[a-z]?\s|[a-z]\s)+/, "").trim();

/** An Excel anchor like "SQ!C7" or "'Part 1'!D12": the sheet and the cell, or null. */
export function parseAnchor(a: string | null | undefined): { sheet: string | null; cell: string } | null {
  const m = (a ?? "").trim().match(/^(?:'?([^'!]+)'?!)?\$?([A-Z]{1,3})\$?(\d{1,6})$/i);
  return m ? { sheet: m[1] ?? null, cell: `${m[2].toUpperCase()}${m[3]}` } : null;
}

/** All the answers as text for pasting into a portal, part by part. */
export function portalText(form: { name: string }, fields: { part: string | null; label: string; value: string }[]): string {
  const out: string[] = [form.name];
  let part: string | null = null;
  for (const f of fields) {
    if ((f.part ?? null) !== part) { part = f.part ?? null; if (part) out.push("", part); }
    out.push(`${f.label}: ${f.value.trim() || "[needs an answer]"}`);
  }
  return out.join("\n");
}
