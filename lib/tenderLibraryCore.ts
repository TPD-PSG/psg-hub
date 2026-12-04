// Tenders and bids, stage 2 (4 Dec 2026): the library's plain rules, shared by routes, pages and
// tests. No imports, so tests can load it directly.

export const TOPICS = [
  ["approach", "Approach"],
  ["hs", "H&S"],
  ["sustainability", "Sustainability"],
  ["social", "Social value"],
  ["edi", "EDI"],
  ["delivery", "Delivery"],
  ["compliance", "Compliance"],
  ["team", "Team"],
  ["quality", "Quality"],
  ["other", "Other"],
] as const;
export const TOPIC_LABEL: Record<string, string> = Object.fromEntries(TOPICS);
export const isTopic = (t: unknown): t is string => typeof t === "string" && TOPICS.some(([k]) => k === t);

/** The library tabs, in the brief's order (also the section menu's keys). */
export const LIBRARY_TABS = [
  { key: "answers", label: "Answer library" },
  { key: "cases", label: "Case studies" },
  { key: "policies", label: "Policies and certificates" },
  { key: "profile", label: "Company profile" },
  { key: "cvs", label: "CVs" },
] as const;
export const isLibraryTab = (t: unknown): t is string => typeof t === "string" && LIBRARY_TABS.some(x => x.key === t);

export const REVIEW_MONTHS_DEFAULT = 6; // Toby, 4 Dec 2026: every 6 months, editable per answer

/** The date an answer is next due a review (null = never reviewed, so due now). */
export function reviewDue(a: { reviewedAt: Date | string | null; reviewMonths: number }): Date | null {
  if (!a.reviewedAt) return null;
  const d = new Date(a.reviewedAt);
  const due = new Date(d);
  due.setUTCMonth(due.getUTCMonth() + Math.max(1, a.reviewMonths || REVIEW_MONTHS_DEFAULT));
  // 31 Aug + 6 months must not roll into March: clamp to the month's last day
  if (due.getUTCDate() !== d.getUTCDate()) due.setUTCDate(0);
  return due;
}
export type AnswerStatus = "current" | "review";
export function answerStatus(a: { reviewedAt: Date | string | null; reviewMonths: number }, now = new Date()): AnswerStatus {
  const due = reviewDue(a);
  return due && due.getTime() > now.getTime() ? "current" : "review";
}
export const ANSWER_STATUS_LABEL: Record<AnswerStatus, string> = { current: "Current", review: "Review due" };

export const wordCount = (s: string | null | undefined) => (s ?? "").trim().split(/\s+/).filter(Boolean).length;

/** Sector tags from a typed list: lower case, unique, short. */
export const cleanTags = (raw: unknown): string | null => {
  const list = (Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(",") : [])
    .map(t => t.trim().toLowerCase().slice(0, 40)).filter(Boolean);
  return [...new Set(list)].slice(0, 12).join(", ") || null;
};

export type Turnover = { year: number; amount: number };
/** Turnover rows from a form: whole years, positive amounts, newest first, one per year. */
export function cleanTurnover(raw: unknown): Turnover[] | { error: string } {
  if (raw == null || raw === "") return [];
  if (!Array.isArray(raw)) return { error: "Send turnover as a list of years" };
  const out = new Map<number, number>();
  for (const r of raw) {
    const o = (r && typeof r === "object" ? r : {}) as { year?: unknown; amount?: unknown };
    if ((o.year === "" || o.year == null) && (o.amount === "" || o.amount == null)) continue;
    const year = Number(o.year), amount = Number(o.amount);
    if (!Number.isInteger(year) || year < 1990 || year > 2100) return { error: "Turnover years are like 2025" };
    if (!Number.isFinite(amount) || amount < 0) return { error: `Give an amount for ${year}` };
    out.set(year, Math.round(amount));
  }
  return [...out].map(([year, amount]) => ({ year, amount })).sort((a, b) => b.year - a.year).slice(0, 6);
}
export function parseTurnover(s: string | null | undefined): Turnover[] {
  try { const v = JSON.parse(s ?? "[]"); const c = cleanTurnover(v); return Array.isArray(c) ? c : []; } catch { return []; }
}

/** UK company number: 8 characters, digits or a 2-letter prefix (SC, NI, OC…) then 6 digits. */
export const isCompanyNumber = (s: string) => /^([0-9]{8}|[A-Z]{2}[0-9]{6})$/.test(s);
/** ICO registration: Z or ZA/ZB… then digits, e.g. ZA123456. */
export const isIcoNumber = (s: string) => /^Z[A-Z]?[0-9]{6,7}$/.test(s);
