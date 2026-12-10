// Recruitment (build plan, 10 Dec 2026): the rules with no database, shared by the server, the pages
// and the tests. Replaces Sage HR Recruitment for Production Solutions Group and The Workshop Stoke.
// Toby's answers (10 Dec): named approvers per company (any one approves jobs and offers); applicants
// kept 6 months after a job closes ("this job only") or 12 months (talent pool); both websites get
// careers pages; Indeed feed and LinkedIn free listings.

export const REC_COMPANIES = ["PSG", "TWS"] as const;
export type RecCode = (typeof REC_COMPANIES)[number];
export const isRecCode = (v: unknown): v is RecCode => typeof v === "string" && (REC_COMPANIES as readonly string[]).includes(v);

// The ten stages from Sage, in order: the default for every job (stage 3 lets a job switch some off)
export const DEFAULT_STAGES = [
  { key: "new", label: "New" },
  { key: "cv_review", label: "CV review" },
  { key: "phone_screen", label: "Phone screen" },
  { key: "interview", label: "Interview" },
  { key: "task", label: "Practical task/tests" },
  { key: "references", label: "Reference check" },
  { key: "culture_fit", label: "Culture-fit meeting" },
  { key: "offer", label: "Offer" },
  { key: "offer_accepted", label: "Offer accepted" },
  { key: "hired", label: "Hired" },
] as const;

export const VISIBILITY = ["draft", "internal", "published"] as const;
export type Visibility = (typeof VISIBILITY)[number];
export const VISIBILITY_LABEL: Record<Visibility, string> = { draft: "Draft", internal: "Internal", published: "Published" };
export const VISIBILITY_MEANS: Record<Visibility, string> = {
  draft: "only the hiring team",
  internal: "staff can see and refer",
  published: "careers pages and job boards",
};
export const PRIORITIES = ["low", "normal", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", normal: "Normal", high: "High" };
export const JOB_STATUS = ["open", "filled", "closed"] as const;
export type JobStatus = (typeof JOB_STATUS)[number];

export type Approval = "none" | "pending" | "approved" | "sent_back";

// Applicants' data (Toby, 10 Dec 2026): settings, these are the starting values
export const KEEP_SETTING = "rec_keep_months";
export const DEFAULT_KEEP = { jobOnlyMonths: 6, talentPoolMonths: 12 };

/** The approver list stored on a company (JSON list of user ids); anything else is an empty list. */
export function parseIds(raw: string | null | undefined): number[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))] : [];
  } catch {
    return [];
  }
}

/** Who may approve a job or offer for a company: its named approvers; admins only while none are named. */
export function canApprove(me: { userId: number; role: string }, approverIds: number[]): boolean {
  if (approverIds.length) return approverIds.includes(me.userId);
  return me.role === "admin";
}

/** Web address for a job on the careers pages, e.g. "workshop-carpenter-tws". */
export function jobSlug(title: string, code: string, taken: (s: string) => boolean): string {
  const base = `${title}-${code}`.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "job";
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
}

/** The one-word state of a job for lists: Closed, Filled, Waiting for approval, Sent back, Draft, Internal or Live. */
export function jobState(j: { status: string; approval: string; visibility: string; closingDate?: Date | string | null }, now = new Date()): { label: string; tone: "good" | "warn" | "bad" | "none" } {
  if (j.status === "filled") return { label: "Filled", tone: "none" };
  if (j.status === "closed") return { label: "Closed", tone: "none" };
  if (j.approval === "pending") return { label: "Waiting for approval", tone: "warn" };
  if (j.approval === "sent_back") return { label: "Sent back", tone: "bad" };
  if (j.visibility === "draft" || j.approval !== "approved") return { label: "Draft", tone: "none" };
  if (j.closingDate && new Date(j.closingDate).getTime() < startOfDay(now).getTime()) return { label: "Past closing date", tone: "warn" };
  return j.visibility === "published" ? { label: "Live", tone: "good" } : { label: "Internal", tone: "good" };
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** True while a job is open and approved, and shown to staff or on the careers pages. */
export const isOpenJob = (j: { status: string; approval: string; visibility: string }) => j.status === "open" && j.approval === "approved" && j.visibility !== "draft";

/** What's missing before a job can go to an approver. */
export function readyToAsk(j: { title?: string | null; advert?: string | null; closingDate?: Date | string | null; hiringManagerId?: number | null }): string[] {
  const missing: string[] = [];
  if (!j.title?.trim()) missing.push("a job title");
  if (!j.advert?.trim()) missing.push("the advert");
  if (!j.closingDate) missing.push("a closing date");
  if (!j.hiringManagerId) missing.push("a hiring manager");
  return missing;
}

/**
 * Changing who can see a job: Internal or Published only once approved (a director's approval before
 * it's posted); back to Draft is always allowed.
 */
export function visibilityError(next: string, approval: string): string | null {
  if (!(VISIBILITY as readonly string[]).includes(next)) return "Pick Draft, Internal or Published";
  if (next !== "draft" && approval !== "approved") return "A job needs a director's approval before it's posted";
  return null;
}

/** Days from today to a date (negative = past), by calendar day. */
export function daysTo(d: Date | string, now = new Date()): number {
  const a = startOfDay(now).getTime(), b = startOfDay(new Date(d)).getTime();
  return Math.round((b - a) / 86400e3);
}
