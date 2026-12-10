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

// ── Stage 2: the apply form and applications ──────────────────────────────────────────────────

export type FieldRule = "off" | "optional" | "required";
export type Question = { label: string; kind: "text" | "yesno"; required: boolean };
export type ApplyForm = { phone: FieldRule; address: FieldRule; cv: Exclude<FieldRule, "off">; portfolio: FieldRule; questions: Question[] };
export const FIELD_RULES: FieldRule[] = ["off", "optional", "required"];
export const FIELD_RULE_LABEL: Record<FieldRule, string> = { off: "Off", optional: "Optional", required: "Required" };

/** Every job starts with this (board 2): name and email always, CV required, phone required, address off. */
export const DEFAULT_APPLY_FORM: ApplyForm = { phone: "required", address: "off", cv: "required", portfolio: "off", questions: [] };
/** The Workshop Stoke's jobs also ask for a link to, or photos of, their work. */
export const defaultApplyForm = (code: string): ApplyForm => (code === "TWS" ? { ...DEFAULT_APPLY_FORM, portfolio: "optional" } : { ...DEFAULT_APPLY_FORM, questions: [] });

const rule = (v: unknown, d: FieldRule): FieldRule => ((FIELD_RULES as unknown[]).includes(v) ? (v as FieldRule) : d);

/** A job's stored form, with anything missing or odd set to the default. */
export function parseApplyForm(raw: string | null | undefined, code = "PSG"): ApplyForm {
  const d = defaultApplyForm(code);
  let v: Record<string, unknown> = {};
  try { const p = JSON.parse(raw ?? "{}"); if (p && typeof p === "object") v = p; } catch { /* default */ }
  const qs = Array.isArray(v.questions) ? v.questions : [];
  return {
    phone: rule(v.phone, d.phone), address: rule(v.address, d.address), portfolio: rule(v.portfolio, d.portfolio),
    cv: v.cv === "optional" ? "optional" : "required",
    questions: qs.slice(0, 10).map((q: { label?: unknown; kind?: unknown; required?: unknown }) => ({
      label: String(q?.label ?? "").trim().slice(0, 300), kind: q?.kind === "yesno" ? "yesno" as const : "text" as const, required: !!q?.required,
    })).filter(q => q.label),
  };
}

// Where an application came from: the careers pages say which; anything else is "Hub"
export const SOURCES: Record<string, string> = {
  psg_site: "Production Solutions Group careers page", tws_site: "TWS careers page", hub: "Added in the Hub",
  indeed: "Indeed", linkedin: "LinkedIn", referral: "Referral", sage: "Sage (moved across)", talent_pool: "Talent pool",
};
export const sourceLabel = (s: string) => SOURCES[s] ?? s;

// Files: a CV as PDF, Word or a photo; photos of work as pictures or PDF
export const CV_TYPES = ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"];
export const WORK_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp", "application/pdf"];
export const MAX_CV_BYTES = 10 * 1024 * 1024;
export const MAX_WORK_FILES = 6;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export type ApplicationInput = Record<string, unknown>;
export type CleanApplication = {
  name: string; email: string; phone: string | null; address: string | null; portfolio: string | null; rightToWork: boolean;
  answers: { q: string; a: string }[]; consent: "job" | "any";
};

/**
 * Check an application against the job's form. Right to work "no" is answered politely and not kept
 * (board 2: "No = politely declined"). Files are checked separately (checkFiles).
 */
export function checkApplication(form: ApplyForm, b: ApplicationInput): { ok: CleanApplication } | { error: string; field?: string } | { declined: string } {
  const name = s(b.name, 120), email = s(b.email, 200).toLowerCase(), phone = s(b.phone, 40), address = s(b.address, 400), portfolio = s(b.portfolio, 500);
  if (!name) return { error: "Please give your name", field: "name" };
  if (!EMAIL.test(email)) return { error: "Please check your email address", field: "email" };
  if (form.phone === "required" && !phone) return { error: "Please give a phone number", field: "phone" };
  if (phone && !/^[+\d][\d ()-]{6,}$/.test(phone)) return { error: "That phone number doesn't look right", field: "phone" };
  if (form.address === "required" && !address) return { error: "Please give your address", field: "address" };
  if (form.portfolio === "required" && !portfolio && b.hasWorkFiles !== true) return { error: "Please add a link to your work, or photos of it", field: "portfolio" };
  if (portfolio && !/^https?:\/\/\S+$/i.test(portfolio)) return { error: "The link to your work should start with http:// or https://", field: "portfolio" };
  const rtw = s(b.rightToWork, 5).toLowerCase();
  if (rtw !== "yes" && rtw !== "no") return { error: "Please say whether you have the right to work in the UK", field: "rightToWork" };
  if (rtw === "no") return { declined: "Thank you for your interest. We can only consider applicants who already have the right to work in the UK, so we can't take your application further this time." };
  const answers: { q: string; a: string }[] = [];
  for (let i = 0; i < form.questions.length; i++) {
    const q = form.questions[i];
    let a = s(b[`q${i}`], 2000);
    if (q.kind === "yesno") a = a.toLowerCase() === "yes" ? "Yes" : a.toLowerCase() === "no" ? "No" : "";
    if (q.required && !a) return { error: `Please answer: ${q.label}`, field: `q${i}` };
    if (a) answers.push({ q: q.label, a });
  }
  const consent = b.consent === "any" ? "any" : b.consent === "job" ? "job" : null;
  if (!consent) return { error: "Please choose how long we may keep your details", field: "consent" };
  return { ok: { name, email, phone: phone || null, address: form.address === "off" ? null : address || null, portfolio: form.portfolio === "off" ? null : portfolio || null, rightToWork: true, answers, consent } };
}

export type IncomingFile = { kind: "cv" | "work"; name: string; type: string; size: number };

/** The CV and photos of work: types, sizes and how many. */
export function checkFiles(form: ApplyForm, files: IncomingFile[]): string | null {
  const cvs = files.filter(f => f.kind === "cv"), work = files.filter(f => f.kind === "work");
  if (cvs.length > 1) return "Please add one CV";
  if (form.cv === "required" && !cvs.length) return "Please add your CV";
  const cv = cvs[0];
  if (cv && !CV_TYPES.includes(cv.type)) return "Your CV should be a PDF, a Word document or a photo";
  if (cv && cv.size > MAX_CV_BYTES) return "Your CV is over 10 MB";
  if (work.length && form.portfolio === "off") return "This job doesn't ask for photos of work";
  if (work.length > MAX_WORK_FILES) return `Please add up to ${MAX_WORK_FILES} photos of your work`;
  if (work.some(f => !WORK_TYPES.includes(f.type))) return "Photos of work should be pictures or PDFs";
  if (files.reduce((a, f) => a + f.size, 0) > MAX_TOTAL_BYTES) return "The files come to over 20 MB: please send fewer or smaller ones";
  if (files.some(f => f.size === 0)) return "One of the files is empty";
  return null;
}

/** A job as the careers pages show it (only published, open, approved and not past its closing date). */
export const onCareersPages = (j: { status: string; approval: string; visibility: string; closingDate: Date | null }, now = new Date()) =>
  j.status === "open" && j.approval === "approved" && j.visibility === "published" && (!j.closingDate || daysTo(j.closingDate, now) >= 0);

// ── Stage 3: the applicants board ─────────────────────────────────────────────────────────────

export type StageKey = (typeof DEFAULT_STAGES)[number]["key"];
export const isStage = (s: unknown): s is StageKey => DEFAULT_STAGES.some(x => x.key === s);
export const stageLabel = (s: string) => DEFAULT_STAGES.find(x => x.key === s)?.label ?? s;
/** New and Hired can't be switched off: every applicant starts at New and ends at Hired. */
export const FIXED_STAGES: readonly StageKey[] = ["new", "hired"];

/** The stages switched off for a job (unknown keys and the two fixed ones dropped). */
export function parseStagesOff(raw: string | null | undefined): StageKey[] {
  let list: unknown = [];
  try { list = JSON.parse(raw || "[]"); } catch { list = []; }
  return Array.isArray(list) ? [...new Set(list.filter(isStage).filter(s => !FIXED_STAGES.includes(s)))] : [];
}

/** The job's stages in the fixed order, with whether each is switched on. */
export function jobStages(raw: string | null | undefined) {
  const off = parseStagesOff(raw);
  return DEFAULT_STAGES.map(s => ({ key: s.key as StageKey, label: s.label, on: !off.includes(s.key), fixed: FIXED_STAGES.includes(s.key) }));
}

/** Why the stages can't be switched off as asked, or null. A stage with applicants in it stays on. */
export function stagesOffError(want: StageKey[], inUse: Set<string>): string | null {
  const fixed = want.find(s => FIXED_STAGES.includes(s));
  if (fixed) return `${stageLabel(fixed)} can't be switched off`;
  const busy = want.find(s => inUse.has(s));
  return busy ? `${stageLabel(busy)} has applicants in it: move them first` : null;
}

export const DISQUALIFY_REASONS = [
  "Not enough experience", "Skills don't match the job", "Salary expectations", "Location or travel", "Didn't attend",
  "Withdrew their application", "Another candidate chosen", "Didn't pass the practical task", "References", "Other",
] as const;

export const APPLICANT_STATUS = ["active", "disqualified", "hired", "withdrawn"] as const;
export const STATUS_LABEL: Record<string, string> = { active: "In progress", disqualified: "Disqualified", hired: "Hired", withdrawn: "Withdrawn" };

/** Fill an email template's {first_name}, {name}, {job_title} and {company}. Unknown {words} stay as they are. */
export function fillTemplate(text: string, v: { name: string; jobTitle: string; company: string }) {
  const vars: Record<string, string> = { first_name: v.name.trim().split(/\s+/)[0] ?? "", name: v.name.trim(), job_title: v.jobTitle, company: v.company };
  return text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** Plain text (as typed in a template) to simple email HTML: paragraphs and line breaks, escaped. */
export function textToHtml(text: string) {
  const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  return text.trim().split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}

export type ApplicantFilters = { job: number | null; stage: string | null; source: string | null; status: string | null; consent: string | null; from: Date | null; to: Date | null; q: string | null };

/** The applicants list's filters from the address (?job=&stage=&source=&status=&consent=&from=&to=&q=). */
export function parseApplicantFilters(p: URLSearchParams): ApplicantFilters {
  const day = (s: string | null, end = false) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T${end ? "23:59:59.999" : "00:00:00"}Z`) : null);
  const job = Number(p.get("job"));
  const pick = <T extends string>(v: string | null, list: readonly T[]) => (v && list.includes(v as T) ? v : null);
  return {
    job: Number.isInteger(job) && job > 0 ? job : null,
    stage: pick(p.get("stage"), DEFAULT_STAGES.map(s => s.key)),
    source: pick(p.get("source"), Object.keys(SOURCES)),
    status: pick(p.get("status"), APPLICANT_STATUS),
    consent: pick(p.get("consent"), ["job", "any"] as const),
    from: day(p.get("from")), to: day(p.get("to"), true),
    q: (p.get("q") ?? "").trim().slice(0, 100) || null,
  };
}

/** One CSV cell: quoted when needed, and a leading = + - @ made harmless for spreadsheets. */
export function csvCell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ── Stage 4: applicant record, interviews, scorecards ─────────────────────────────────────────

/** What happens when someone reaches a stage (the stage's cog on the board). */
export type StageAction = { emailTemplateId: number | null; emailTeam: boolean; scorecard: boolean };
export type StageActions = Partial<Record<StageKey, StageAction>>;

/** Out of the box: the practical task stage emails the brief and asks for a scorecard; interviews ask for one too. */
export const DEFAULT_ACTIONS: StageActions = {
  interview: { emailTemplateId: null, emailTeam: true, scorecard: true },
  task: { emailTemplateId: null, emailTeam: false, scorecard: true },
  culture_fit: { emailTemplateId: null, emailTeam: true, scorecard: true },
};

export function parseStageActions(raw: string | null | undefined): StageActions {
  let o: unknown = {};
  try { o = JSON.parse(raw || "{}"); } catch { o = {}; }
  const src = o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).length ? (o as Record<string, unknown>) : (DEFAULT_ACTIONS as Record<string, unknown>);
  const out: StageActions = {};
  for (const [k, v] of Object.entries(src)) {
    if (!isStage(k) || !v || typeof v !== "object") continue;
    const a = v as Record<string, unknown>;
    const t = Number(a.emailTemplateId);
    out[k] = { emailTemplateId: Number.isInteger(t) && t > 0 ? t : null, emailTeam: a.emailTeam === true, scorecard: a.scorecard === true };
  }
  return out;
}

export const DEFAULT_CRITERIA = ["Skills and experience", "Quality of work", "Safety", "Teamwork", "Communication"];

export function parseCriteria(raw: string | null | undefined): string[] {
  let list: unknown = null;
  try { list = JSON.parse(raw || "null"); } catch { list = null; }
  const clean = Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === "string").map(x => x.trim().slice(0, 80)).filter(Boolean))].slice(0, 10) : [];
  return clean.length ? clean : DEFAULT_CRITERIA;
}

export const RECOMMEND = { yes: "Yes, hire", maybe: "Maybe", no: "No" } as const;

/** A scorecard as sent: every heading scored 1–5, an overall score and a recommendation. */
export function checkScorecard(criteria: string[], b: Record<string, unknown>): { ok: { ratings: { c: string; s: number }[]; overall: number; recommend: string; note: string | null } } | { error: string } {
  const given = Array.isArray(b.ratings) ? b.ratings : [];
  const ratings: { c: string; s: number }[] = [];
  for (const c of criteria) {
    const r = given.find((x: unknown) => x && typeof x === "object" && (x as { c?: unknown }).c === c) as { s?: unknown } | undefined;
    const s = Number(r?.s);
    if (!Number.isInteger(s) || s < 1 || s > 5) return { error: `Score "${c}" from 1 to 5` };
    ratings.push({ c, s });
  }
  const overall = Number(b.overall);
  if (!Number.isInteger(overall) || overall < 1 || overall > 5) return { error: "Give an overall score from 1 to 5" };
  if (typeof b.recommend !== "string" || !(b.recommend in RECOMMEND)) return { error: "Say whether you'd hire them" };
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 4000) : null;
  return { ok: { ratings, overall, recommend: b.recommend, note } };
}

/** Everyone's scores, but only for someone who has sent in their own (people score on their own first). */
export function visibleScorecards<T extends { userId: number }>(cards: T[], me: number): { mine: T | null; others: T[] | null; count: number } {
  const mine = cards.find(c => c.userId === me) ?? null;
  return { mine, others: mine ? cards.filter(c => c.userId !== me) : null, count: cards.length };
}

export const WHERE_KINDS = { in_person: "In person", teams: "Teams", zoom: "Zoom", phone: "Phone call" } as const;
export const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

/** Interview times offered: in the future, on the quarter hour or not, no repeats, up to 10. */
export function checkSlots(raw: unknown, now = new Date()): { ok: Date[] } | { error: string } {
  const list = Array.isArray(raw) ? raw : [];
  const times = [...new Set(list.map(x => new Date(String(x)).getTime()).filter(t => Number.isFinite(t)))].sort((a, b) => a - b);
  if (!times.length) return { error: "Offer at least one time" };
  if (times.length > 10) return { error: "Offer up to 10 times" };
  if (times[0] < now.getTime()) return { error: "Offer times in the future" };
  return { ok: times.map(t => new Date(t)) };
}

/** "Mon 14 Dec, 10:00 to 11:00" in UK time. */
export function slotLine(start: Date | string, lengthMins: number) {
  const s = new Date(start), e = new Date(s.getTime() + lengthMins * 60_000);
  const t = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return `${s.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" })}, ${t(s)} to ${t(e)}`;
}

/** The calendar file for an interview (or its cancellation). */
export function interviewIcs(o: { id: number; seq: number; title: string; start: Date; lengthMins: number; location: string | null; description: string; cancel?: boolean; stamp?: Date }) {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const enc = new TextEncoder();
  const fold = (line: string) => {
    const parts: string[] = [];
    let cur = "", bytes = 0;
    for (const ch of line) {
      const n = enc.encode(ch).length;
      if (bytes + n > (parts.length ? 74 : 75)) { parts.push(cur); cur = ""; bytes = 0; }
      cur += ch; bytes += n;
    }
    parts.push(cur);
    return parts.map((x, i) => (i ? " " : "") + x).join("\r\n");
  };
  const end = new Date(o.start.getTime() + o.lengthMins * 60_000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Production Solutions Group//PSG Hub Recruitment//EN", "CALSCALE:GREGORIAN", `METHOD:${o.cancel ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT", `UID:psg-rec-interview-${o.id}@psg-hub`, `SEQUENCE:${o.seq}`, `DTSTAMP:${utc(o.stamp ?? new Date())}`,
    `DTSTART:${utc(o.start)}`, `DTEND:${utc(end)}`, `SUMMARY:${esc(o.title)}`,
    ...(o.location ? [`LOCATION:${esc(o.location)}`] : []), `DESCRIPTION:${esc(o.description)}`,
    `STATUS:${o.cancel ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}

/** Experience lines as kept: role and company needed, the rest optional, up to 20. */
export function parseExperience(raw: unknown): { role: string; company: string; from: string; to: string; note: string }[] {
  let list: unknown = raw;
  if (typeof raw === "string") { try { list = JSON.parse(raw); } catch { list = []; } }
  if (!Array.isArray(list)) return [];
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return list.map(x => (x && typeof x === "object" ? x as Record<string, unknown> : {}))
    .map(x => ({ role: s(x.role, 120), company: s(x.company, 120), from: s(x.from, 20), to: s(x.to, 20), note: s(x.note, 1000) }))
    .filter(x => x.role || x.company).slice(0, 20);
}

// ── Stage 5: offers and onboarding ────────────────────────────────────────────────────────────

export const OFFER_STATUS: Record<string, string> = {
  draft: "Draft", pending: "Waiting for approval", sent_back: "Sent back", approved: "Approved, not sent", sent: "Sent to them",
  accepted: "Signed", declined: "Declined", withdrawn: "Withdrawn",
};
/** Offers still in play: only one at a time per applicant. */
export const LIVE_OFFER = ["draft", "pending", "sent_back", "approved", "sent"];

export const longUkDate = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" });

export type OfferVars = { name: string; jobTitle: string; company: string; salary: string; hours: string | null; startDate: Date | string; probation: string; location: string | null; employmentType: string | null };

/** Fills an offer or contract template's {braces}. [Square brackets] are left for HR's own words. */
export function fillOffer(text: string, v: OfferVars) {
  const map: Record<string, string> = {
    first_name: v.name.trim().split(/\s+/)[0] ?? v.name, name: v.name.trim(), job_title: v.jobTitle, company: v.company, salary: v.salary,
    hours: v.hours || "[hours]", start_date: longUkDate(v.startDate), probation: v.probation, location: v.location || "[place of work]", employment_type: v.employmentType || "[employment type]",
  };
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in map ? map[k] : m));
}

/** Offer fields from the form. Probation has no default: it depends on the person and the role. */
export function checkOffer(b: Record<string, unknown>, today: string): { ok: { jobTitle: string; salary: string; hours: string | null; startDate: Date; probation: string; letter: string; contract: string } } | { error: string } {
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const jobTitle = s(b.jobTitle, 120), salary = s(b.salary, 120), probation = s(b.probation, 120), letter = s(b.letter, 20000), contract = s(b.contract, 20000);
  const day = s(b.startDate, 10);
  if (!jobTitle) return { error: "Add the job title" };
  if (!salary) return { error: "Add the salary" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T12:00:00Z`))) return { error: "Choose a start date" };
  if (day < today) return { error: "The start date has passed" };
  if (!probation) return { error: "Add the probation period for this person and role (for example 3 months, 6 months, or none)" };
  if (!letter) return { error: "The offer letter is empty" };
  if (!contract) return { error: "The contract summary is empty" };
  if (/\[[^\]\n]{2,80}\]/.test(letter) || /\[[^\]\n]{2,80}\]/.test(contract)) return { error: "Replace every [square bracket] in the letter and contract with your own wording first" };
  return { ok: { jobTitle, salary, hours: s(b.hours, 120) || null, startDate: new Date(`${day}T12:00:00Z`), probation, letter, contract } };
}

export const ONBOARD_ITEMS = [
  { key: "right_to_work", label: "Right to work checked", note: "See their original documents (or a share code check) before they start, and add a copy" },
  { key: "references", label: "Two references", note: "Asked for by email; or add one you've had another way" },
  { key: "contract", label: "Contract signed", note: "Done when they sign the offer and contract summary" },
  { key: "starter_form", label: "New starter form", note: "Bank, NI number, address and emergency contact, filled in by them" },
  { key: "policies", label: "Policies read and signed", note: "On the new starter form" },
  { key: "kit", label: "Kit and PPE", note: "What they need on day one, sizes and who's sorting it" },
  { key: "induction", label: "Induction booked", note: "Who and when" },
] as const;
export type OnboardKey = (typeof ONBOARD_ITEMS)[number]["key"];
export const isOnboardKey = (k: unknown): k is OnboardKey => ONBOARD_ITEMS.some(i => i.key === k);
/** Ticked automatically, never by hand */
export const AUTO_ITEMS: OnboardKey[] = ["contract", "starter_form", "policies"];
export type OnboardItem = { done: boolean; at?: string; by?: number | null; note?: string };

export function parseItems(raw: string | null | undefined): Partial<Record<OnboardKey, OnboardItem>> {
  try {
    const v = JSON.parse(raw ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Partial<Record<OnboardKey, OnboardItem>> = {};
    for (const i of ONBOARD_ITEMS) {
      const x = (v as Record<string, unknown>)[i.key] as Record<string, unknown> | undefined;
      if (x && typeof x === "object") out[i.key] = { done: x.done === true, at: typeof x.at === "string" ? x.at : undefined, by: typeof x.by === "number" ? x.by : null, note: typeof x.note === "string" ? x.note.slice(0, 1000) : undefined };
    }
    return out;
  } catch {
    return {};
  }
}

export type StarterForm = {
  address: string; dateOfBirth: string; niNumber: string; bankName: string; sortCode: string; accountNumber: string;
  emergencyName: string; emergencyRelationship: string; emergencyPhone: string;
};

/** The new starter form: every field needed for payroll and an emergency. */
export function checkStarterForm(b: Record<string, unknown>, today: string): { ok: StarterForm } | { error: string; field: string } {
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const f = {
    address: s(b.address, 400), dateOfBirth: s(b.dateOfBirth, 10), niNumber: s(b.niNumber, 20).toUpperCase().replace(/\s+/g, ""),
    bankName: s(b.bankName, 120), sortCode: s(b.sortCode, 12).replace(/[\s-]/g, ""), accountNumber: s(b.accountNumber, 12).replace(/\s/g, ""),
    emergencyName: s(b.emergencyName, 120), emergencyRelationship: s(b.emergencyRelationship, 60), emergencyPhone: s(b.emergencyPhone, 30),
  };
  if (!f.address) return { error: "Add your home address", field: "address" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dateOfBirth) || f.dateOfBirth >= today || f.dateOfBirth < "1900-01-01") return { error: "Add your date of birth", field: "dateOfBirth" };
  if (!/^(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/.test(f.niNumber)) return { error: "That National Insurance number doesn't look right (two letters, six numbers and a letter, like AB 12 34 56 C)", field: "niNumber" };
  if (!f.bankName) return { error: "Add the name on your bank account", field: "bankName" };
  if (!/^\d{6}$/.test(f.sortCode)) return { error: "A sort code is 6 numbers", field: "sortCode" };
  if (!/^\d{8}$/.test(f.accountNumber)) return { error: "An account number is 8 numbers", field: "accountNumber" };
  if (!f.emergencyName) return { error: "Add an emergency contact", field: "emergencyName" };
  if (!f.emergencyRelationship) return { error: "Say who they are to you", field: "emergencyRelationship" };
  if (!/^[+\d][\d\s()-]{6,}$/.test(f.emergencyPhone)) return { error: "Add your emergency contact's phone number", field: "emergencyPhone" };
  return { ok: f };
}
export const maskEnd = (v: string, keep = 4) => (v.length <= keep ? v : `${"•".repeat(v.length - keep)}${v.slice(-keep)}`);

// ── Stage 6: keeping rules, job boards, reports, the move from Sage ──────────────────────────

export type Keep = { jobOnlyMonths: number; talentPoolMonths: number };
export function parseKeep(raw: string | null | undefined): Keep {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<Keep>;
    const n = (x: unknown, d: number) => (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 60 ? (x as number) : d);
    return { jobOnlyMonths: n(v.jobOnlyMonths, DEFAULT_KEEP.jobOnlyMonths), talentPoolMonths: n(v.talentPoolMonths, DEFAULT_KEEP.talentPoolMonths) };
  } catch {
    return { ...DEFAULT_KEEP };
  }
}
export function addMonths(d: Date, months: number) {
  const x = new Date(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + months);
  x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate()));
  return x;
}

type KeepApplicant = { consent: string; consentAt: Date; status: string; job: { status: string; closedAt: Date | null } };
/** When an applicant's details are due to be deleted, and by which rule; null = kept (hired, or their job is still open). */
export function deleteDue(a: KeepApplicant, keep: Keep): { at: Date; rule: "job_only" | "talent_pool" } | null {
  if (a.status === "hired") return null;
  const jobOpen = a.job.status === "open";
  if (a.consent === "any") {
    if (jobOpen && a.status === "active") return null; // still in the running: the pool rule waits until they're not
    return { at: addMonths(a.consentAt, keep.talentPoolMonths), rule: "talent_pool" };
  }
  if (jobOpen || !a.job.closedAt) return null;
  return { at: addMonths(a.job.closedAt, keep.jobOnlyMonths), rule: "job_only" };
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")}]]>`;
export type FeedItem = { slug: string; title: string; company: string; code: string; location: string | null; employmentType: string | null; salary: string | null; advert: string; postedAt: string | null; closingDate: string | null; url: string };
/** "Full time", "Part time", "Fixed term"… as job boards want it. */
export function feedJobType(t: string | null): { indeed: string; linkedin: string } {
  const s = (t ?? "").toLowerCase();
  if (/part/.test(s)) return { indeed: "parttime", linkedin: "PART_TIME" };
  if (/fixed|contract|temp/.test(s)) return { indeed: "contract", linkedin: "CONTRACT" };
  if (/apprentice|intern/.test(s)) return { indeed: "internship", linkedin: "INTERNSHIP" };
  return { indeed: "fulltime", linkedin: "FULL_TIME" };
}
const textAdvert = (s: string) => s.split("\n").map(l => l.trimEnd()).join("\n").trim();

/** Indeed's XML job feed (organic, free listings). */
export function indeedXml(jobs: FeedItem[], publisherUrl: string, now = new Date()) {
  const rows = jobs.map(j => `  <job>
    <title>${cdata(j.title)}</title>
    <date>${cdata(new Date(j.postedAt ?? now).toUTCString())}</date>
    <referencenumber>${cdata(`${j.code}-${j.slug}`)}</referencenumber>
    <url>${cdata(j.url)}</url>
    <company>${cdata(j.company)}</company>
    <city>${cdata(j.location ?? "Stoke-on-Trent")}</city>
    <country>${cdata("GB")}</country>
    <description>${cdata(textAdvert(j.advert).replace(/\n/g, "<br>"))}</description>
    <salary>${cdata(j.salary ?? "")}</salary>
    <jobtype>${cdata(feedJobType(j.employmentType).indeed)}</jobtype>${j.closingDate ? `\n    <expirationdate>${cdata(j.closingDate)}</expirationdate>` : ""}
  </job>`);
  return `<?xml version="1.0" encoding="utf-8"?>\n<source>\n  <publisher>Production Solutions Group</publisher>\n  <publisherurl>${xml(publisherUrl)}</publisherurl>\n  <lastBuildDate>${xml(now.toUTCString())}</lastBuildDate>\n${rows.join("\n")}\n</source>\n`;
}

/** LinkedIn's XML job feed (free "limited listings"). companyId is each company's LinkedIn page id. */
export function linkedinXml(jobs: FeedItem[], companyIds: Record<string, string>, publisherUrl: string, now = new Date()) {
  const rows = jobs.map(j => `  <job>
    <partnerJobId>${cdata(`${j.code}-${j.slug}`)}</partnerJobId>
    <company>${cdata(j.company)}</company>${companyIds[j.code] ? `\n    <companyId>${cdata(companyIds[j.code])}</companyId>` : ""}
    <title>${cdata(j.title)}</title>
    <description>${cdata(`${j.salary ? `Salary: ${j.salary}<br><br>` : ""}${textAdvert(j.advert).replace(/\n/g, "<br>")}`)}</description>
    <applyUrl>${cdata(j.url)}</applyUrl>
    <location>${cdata(`${j.location ?? "Stoke-on-Trent"}, United Kingdom`)}</location>
    <country>${cdata("GB")}</country>
    <jobtype>${cdata(feedJobType(j.employmentType).linkedin)}</jobtype>
    <listDate>${cdata(new Date(j.postedAt ?? now).toISOString().slice(0, 10))}</listDate>${j.closingDate ? `\n    <expirationDate>${cdata(j.closingDate)}</expirationDate>` : ""}
  </job>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<source>\n  <lastBuildDate>${xml(now.toUTCString())}</lastBuildDate>\n  <publisherUrl>${xml(publisherUrl)}</publisherUrl>\n  <publisher>Production Solutions Group</publisher>\n${rows.join("\n")}\n</source>\n`;
}

/** Applications that came through a job board say so (the websites pass ?via= on). */
export const VIA = ["indeed", "linkedin", "referral"] as const;
export const isVia = (v: unknown): v is (typeof VIA)[number] => typeof v === "string" && (VIA as readonly string[]).includes(v);

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
}
export const daysBetween = (a: Date, b: Date) => Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400e3));

// The move from Sage HR: Sage's stage names onto ours, and "any position" consent onto the talent pool.
export function sageStage(name: unknown): StageKey {
  const s = String(name ?? "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  const exact = DEFAULT_STAGES.find(x => x.label.toLowerCase().replace(/[^a-z]+/g, " ").trim() === s);
  if (exact) return exact.key;
  if (/hired|employed/.test(s)) return "hired";
  if (/accept/.test(s)) return "offer_accepted";
  if (/offer/.test(s)) return "offer";
  if (/culture/.test(s)) return "culture_fit";
  if (/reference/.test(s)) return "references";
  if (/task|test|practical/.test(s)) return "task";
  if (/interview/.test(s)) return "interview";
  if (/phone|screen/.test(s)) return "phone_screen";
  if (/review|cv/.test(s)) return "cv_review";
  return "new";
}
export function sageConsent(v: unknown): "any" | "job" {
  const s = typeof v === "string" ? v.toLowerCase() : v === true ? "any" : "";
  return /any|all|future|talent|pool/.test(s) ? "any" : "job";
}
/** A first guess at which company a Sage job belongs to (all sit under PSG in Sage); the import page lets you change each. */
export const sageGuessCompany = (title: string, dept: string | null) => (/workshop|tws|carpent|scenic|fabricat|joiner|metal|weld|paint|cnc/i.test(`${title} ${dept ?? ""}`) ? "TWS" : "PSG");
