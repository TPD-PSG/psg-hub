// Group H&S stage 3 (10 Dec 2026): risk assessment rules, safe for the browser. One layout and one
// scale for the whole group (build plan "Risk assessment layout"): likelihood × severity 1–5, before
// and after the control measures; the ratings work themselves out; the editor's checks are here so
// the page and the API apply the same ones.
import { bandOf, isHigh, validScore, type Bands, DEFAULT_BANDS, type Band } from "./hsCore.ts";

export const LIKELIHOOD = ["Very unlikely", "Unlikely", "Fairly likely", "Likely", "Very likely"] as const;
export const SEVERITY = ["Insignificant", "Minor", "Moderate", "Major", "Catastrophic"] as const;
export const LIKELIHOOD_SHORT = ["VU", "U", "FL", "L", "VL"] as const;
export const SEVERITY_SHORT = ["In", "Mi", "Mo", "Ma", "Ca"] as const;

export const AFFECTED = [
  { key: "employees", label: "Employees" },
  { key: "contractors", label: "Contractors" },
  { key: "public", label: "Public" },
  { key: "visitors", label: "Visitors" },
  { key: "pregnant", label: "Pregnant women" },
  { key: "young", label: "Young people" },
] as const;
export type AffectedKey = (typeof AFFECTED)[number]["key"];
export type Affected = Partial<Record<AffectedKey, boolean>>;
export function parseAffected(s: string | null | undefined): Affected {
  try {
    const v = JSON.parse(s ?? "{}");
    return Object.fromEntries(AFFECTED.filter(a => typeof v?.[a.key] === "boolean").map(a => [a.key, v[a.key]])) as Affected;
  } catch { return {}; }
}

export const RA_STATUS = ["to_write", "draft", "current", "archived"] as const;
export type RaStatus = (typeof RA_STATUS)[number];
export const REVIEW_MONTHS = 12;
export const REVIEW_NOTE = "Risk assessments should be reviewed regularly - after accidents, near misses and when significant changes in personnel or work practice occur.";

/** The next free ref for a company: "TWS 37.01" after TWS 36.xx. */
export function nextRef(code: string, refs: string[]): string {
  let top = 0;
  for (const r of refs) {
    const m = new RegExp(`^${code}\\s+(\\d+)\\.`).exec(r);
    if (m) top = Math.max(top, Number(m[1]));
  }
  return `${code} ${String(top + 1).padStart(2, "0")}.01`;
}
export const refOk = (code: string, ref: string) => new RegExp(`^${code} \\d{2,3}\\.\\d{2}$`).test(ref);

export type HazardRow = {
  hazard: string; effects: string | null; likelihood: number; severity: number; controls: string | null; furtherAction: string | null;
  revisedLikelihood: number | null; revisedSeverity: number | null; actionOwner: string | null; actionDue: string | Date | null; severityReason: string | null;
};
export type RaForChecks = {
  title: string; location: string | null; description: string | null; affected: Affected; hazards: HazardRow[];
};

/** Before and after: the scores, factors and bands of one row. */
export function rowScores(h: Pick<HazardRow, "likelihood" | "severity" | "revisedLikelihood" | "revisedSeverity">, bands: Bands = DEFAULT_BANDS) {
  const before = validScore(h.likelihood) && validScore(h.severity) ? h.likelihood * h.severity : null;
  const after = validScore(h.revisedLikelihood) && validScore(h.revisedSeverity) ? h.revisedLikelihood! * h.revisedSeverity! : null;
  return { before, after, beforeBand: before ? bandOf(before, bands) : null, afterBand: after ? bandOf(after, bands) : null };
}

/** The highest score before and after across the rows (the register's two columns). */
export function raScores(hazards: HazardRow[], bands: Bands = DEFAULT_BANDS): { before: number | null; after: number | null; beforeBand: Band | null; afterBand: Band | null } {
  let before: number | null = null, after: number | null = null;
  for (const h of hazards) {
    const s = rowScores(h, bands);
    if (s.before !== null) before = Math.max(before ?? 0, s.before);
    if (s.after !== null) after = Math.max(after ?? 0, s.after);
  }
  return { before, after, beforeBand: before ? bandOf(before, bands) : null, afterBand: after ? bandOf(after, bands) : null };
}
export const stillHigh = (hazards: HazardRow[], bands: Bands = DEFAULT_BANDS) => hazards.some(h => { const b = rowScores(h, bands).afterBand; return !!b && isHigh(b); });

export type Problem = { row: number | null; text: string };
const blank = (s: string | null | undefined) => !s || !s.trim();
/** "Monitor" (or "monitor daily", "review") alone isn't a further action. */
export const onlyMonitor = (s: string | null | undefined) => !blank(s) && /^\s*(monitor|monitoring|review|ongoing|none|n\/?a)\b[\s\w]{0,20}$/i.test(s!.trim());

/**
 * What stops it being signed: every field filled, scores 1–5 before and after, a row still Medium
 * after controls needs a real further action with an owner and a date, severity doesn't drop after
 * controls without a reason. (Still High after controls is allowed, but only a director countersigns it.)
 */
export function signOffProblems(ra: RaForChecks, bands: Bands = DEFAULT_BANDS): Problem[] {
  const out: Problem[] = [];
  if (blank(ra.title)) out.push({ row: null, text: "Give the activity a name" });
  if (blank(ra.location)) out.push({ row: null, text: "Say where (location)" });
  if (blank(ra.description)) out.push({ row: null, text: "Describe the activity" });
  if (AFFECTED.some(a => typeof ra.affected[a.key] !== "boolean")) out.push({ row: null, text: "Answer yes or no for everyone who may be affected" });
  if (!ra.hazards.length) out.push({ row: null, text: "Add at least one hazard" });
  ra.hazards.forEach((h, i) => {
    const n = i + 1;
    const missing = [blank(h.hazard) && "the hazard", blank(h.effects) && "possible harm", blank(h.controls) && "control measures"].filter(Boolean);
    if (missing.length) out.push({ row: i, text: `Hazard ${n}: fill in ${missing.join(", ")}` });
    if (!validScore(h.likelihood) || !validScore(h.severity)) out.push({ row: i, text: `Hazard ${n}: score likelihood and severity 1–5` });
    if (!validScore(h.revisedLikelihood) || !validScore(h.revisedSeverity)) out.push({ row: i, text: `Hazard ${n}: score it again after the control measures` });
    const s = rowScores(h, bands);
    if (s.afterBand === "medium" && (blank(h.furtherAction) || onlyMonitor(h.furtherAction) || blank(h.actionOwner) || !h.actionDue))
      out.push({ row: i, text: `Hazard ${n} is still Medium: give a further action (not just "monitor") with an owner and a date` });
    if (validScore(h.revisedSeverity) && validScore(h.severity) && h.revisedSeverity! < h.severity && blank(h.severityReason))
      out.push({ row: i, text: `Hazard ${n}: severity drops after controls; say why (e.g. a guard removes the hazard)` });
  });
  return out;
}

export type DisplayStatus = "to_write" | "draft" | "assessed" | "still_high" | "signed" | "review_due" | "archived";
export const DISPLAY_LABEL: Record<DisplayStatus, string> = {
  to_write: "To write", draft: "Draft", assessed: "Countersign", still_high: "Still HIGH", signed: "Signed", review_due: "Review due", archived: "Archived",
};
/** How the register shows it. Current but not countersigned (signed on paper before the Hub, or waiting) reads Countersign. */
export function displayStatus(ra: { status: string; assessedAt: Date | string | null; counterAt: Date | string | null; reviewDue: Date | string | null; hazards: HazardRow[] }, bands: Bands = DEFAULT_BANDS, now = new Date()): DisplayStatus {
  if (ra.status === "to_write") return "to_write";
  if (ra.status === "archived") return "archived";
  if (ra.status === "draft") return ra.assessedAt ? "assessed" : "draft";
  if (ra.reviewDue && new Date(ra.reviewDue) < now) return "review_due";
  if (stillHigh(ra.hazards, bands)) return "still_high";
  return ra.counterAt ? "signed" : "assessed";
}

export const reviewFrom = (d: Date) => { const x = new Date(d); x.setMonth(x.getMonth() + REVIEW_MONTHS); return x; };
/** Bullets: one control measure a line (the Word files and the editor both write them that way). */
export const lines = (s: string | null | undefined) => (s ?? "").split(/\n+/).map(x => x.replace(/^\s*[-•·*]\s*/, "").trim()).filter(Boolean);
