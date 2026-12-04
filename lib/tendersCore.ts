// Tenders and bids (build brief, stage 1, 4 Dec 2026): the shared rules, safe in the browser.
// Stages of the board, the six go / no-go checks, countdowns and the figures above the board.
import { daysUntilUk } from "./dateRules.ts";

export const TENDER_STAGES = [
  { key: "watching", label: "Watching" },
  { key: "deciding", label: "Deciding" },
  { key: "bidding", label: "Bidding" },
  { key: "submitted", label: "Submitted" },
  { key: "result", label: "Result" },
] as const;
export type TenderStage = (typeof TENDER_STAGES)[number]["key"];
export const isTenderStage = (s: unknown): s is TenderStage => TENDER_STAGES.some(x => x.key === s);

export const OUTCOMES = [
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "nogo", label: "No-go" },
] as const;
export type Outcome = (typeof OUTCOMES)[number]["key"];
export const isOutcome = (s: unknown): s is Outcome => OUTCOMES.some(x => x.key === s);
export const OUTCOME_LABEL: Record<string, string> = Object.fromEntries(OUTCOMES.map(o => [o.key, o.label]));

export const SOURCES = [
  { key: "manual", label: "Added by hand" },
  { key: "find_a_tender", label: "Find a Tender" },
  { key: "contracts_finder", label: "Contracts Finder" },
] as const;
export const isSource = (s: unknown): boolean => SOURCES.some(x => x.key === s);

/** Portals we bid through most (Toby, 4 Dec 2026); anything else can be typed. */
export const PORTALS = ["In-tend", "The Chest", "Atamis", "Panacea", "ProContract", "Delta eSourcing", "Find a Tender"];

// ── Go / no-go ────────────────────────────────────────────────────────────────

export const CHECKS = [
  { key: "fit", label: "Fits what we do", hint: "Is this our kind of work?" },
  { key: "dates", label: "Can we deliver on the dates?", hint: "Against the production calendar" },
  { key: "value", label: "Value against effort", hint: "Contract value against the days it takes to write" },
  { key: "evidence", label: "Do we have the evidence?", hint: "Case studies, accreditations, references" },
  { key: "relationship", label: "Relationship with the buyer", hint: "None yet, or existing" },
  { key: "risk", label: "Risk", hint: "Contract terms, payment terms, penalties" },
] as const;
export type CheckKey = (typeof CHECKS)[number]["key"];

export const SCORES = [
  { key: "strong", label: "Strong", tone: "good" },
  { key: "partly", label: "Partly", tone: "warn" },
  { key: "check", label: "Check", tone: "warn" },
  { key: "weak", label: "Weak", tone: "bad" },
] as const;
export type Score = (typeof SCORES)[number]["key"];
export const isScore = (s: unknown): s is Score => SCORES.some(x => x.key === s);
export type Checks = Partial<Record<CheckKey, { score: Score | null; note: string }>>;

/** Parse stored checks, keeping only known checks and scores. */
export function parseChecks(raw: string | null | undefined): Checks {
  let o: unknown = null;
  try { o = raw ? JSON.parse(raw) : null; } catch { o = null; }
  const out: Checks = {};
  if (!o || typeof o !== "object") return out;
  for (const c of CHECKS) {
    const v = (o as Record<string, unknown>)[c.key];
    if (!v || typeof v !== "object") continue;
    const score = (v as { score?: unknown }).score;
    const note = (v as { note?: unknown }).note;
    out[c.key] = { score: isScore(score) ? score : null, note: typeof note === "string" ? note.slice(0, 300) : "" };
  }
  return out;
}

// ── Countdowns ────────────────────────────────────────────────────────────────

/** Days left to close (UK calendar days), null without a date. */
export const daysLeft = (closesAt: string | Date | null | undefined, now = new Date()) => (closesAt ? daysUntilUk(closesAt, now) : null);

/** The countdown chip: red at 3 days or fewer, amber up to 7 (the brief and its mock-up), else green. */
export function countdown(closesAt: string | Date | null | undefined, now = new Date()): { text: string; tone: "bad" | "warn" | "good" | null } | null {
  if (!closesAt) return null;
  const closed = new Date(closesAt).getTime() <= now.getTime();
  const d = daysUntilUk(closesAt, now);
  if (closed) return { text: "Closed", tone: null };
  if (d <= 0) return { text: "Closes today", tone: "bad" };
  if (d === 1) return { text: "1 day left", tone: "bad" };
  if (d <= 3) return { text: `${d} days left`, tone: "bad" };
  if (d <= 7) return { text: `${d} days left`, tone: "warn" };
  if (d < 14) return { text: `${d} days left`, tone: "good" };
  return { text: `${Math.floor(d / 7)} weeks left`, tone: "good" };
}

/** Still being worked on (not yet submitted or decided). */
export const isOpenTender = (t: { stage: string }) => t.stage === "watching" || t.stage === "deciding" || t.stage === "bidding";

/** Needs a go / no-go today: not decided yet, still open, and closing in 3 days or fewer. */
export const needsDecision = (t: { stage: string; decision: string | null; closesAt: string | Date | null }, now = new Date()) =>
  (t.stage === "watching" || t.stage === "deciding") && !t.decision && !!t.closesAt && new Date(t.closesAt).getTime() > now.getTime() && daysUntilUk(t.closesAt, now) <= 3;

// ── Figures above the board ───────────────────────────────────────────────────

type StatTender = { title: string; stage: string; value: number | null; framework: boolean; closesAt: string | Date | null; outcome: string | null; resultAt: string | Date | null };

export function boardStats(tenders: StatTender[], now = new Date()) {
  const soon = tenders
    .filter(t => isOpenTender(t) && t.closesAt && new Date(t.closesAt).getTime() > now.getTime() && daysUntilUk(t.closesAt, now) <= 7)
    .sort((a, b) => new Date(a.closesAt!).getTime() - new Date(b.closesAt!).getTime());
  // In play: everything not yet in Result, frameworks left out (their headline value isn't ours to win)
  const inPlay = tenders.filter(t => t.stage !== "result" && !t.framework).reduce((s, t) => s + (t.value ?? 0), 0);
  const yearAgo = now.getTime() - 365 * 86400e3;
  const decided = tenders.filter(t => (t.outcome === "won" || t.outcome === "lost") && t.resultAt && new Date(t.resultAt).getTime() >= yearAgo);
  const won = decided.filter(t => t.outcome === "won").length;
  return {
    closingSoon: soon.length,
    firstClosing: soon[0] ? { title: soon[0].title, closesAt: soon[0].closesAt } : null,
    inPlay,
    winRate: decided.length ? Math.round((won / decided.length) * 100) : null,
    decidedCount: decided.length,
  };
}

/** £542k, £1.2m, £90k, £850 */
export function shortMoney(n: number | null | undefined): string {
  if (n == null) return "";
  if (n >= 1e9) return `£${+(n / 1e9).toFixed(1)}bn`;
  if (n >= 1e6) return `£${+(n / 1e6).toFixed(1)}m`;
  if (n >= 1e3) return `£${Math.round(n / 1e3)}k`;
  return `£${Math.round(n)}`;
}

/** "Mon 7 Dec 12:00" (UK time); 23:59 reads "midnight" (the end of that day). */
export function closeLabel(d: string | Date | null | undefined): string {
  if (!d) return "No closing date";
  const date = new Date(d);
  const day = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return `${day} ${time === "23:59" ? "midnight" : time}`;
}

/** Bid-writing time: hours, days (8 hours a day) and cost where rates are known. */
export function timeTotals(entries: { hours: number; dayRate: number | null }[]) {
  const hours = entries.reduce((s, e) => s + e.hours, 0);
  const cost = entries.reduce((s, e) => s + (e.dayRate != null ? (e.hours / 8) * e.dayRate : 0), 0);
  const unratedHours = entries.filter(e => e.dayRate == null).reduce((s, e) => s + e.hours, 0);
  return { hours, days: hours / 8, cost, unratedHours };
}

/** A UK wall-clock time as a real instant (GMT or BST, whichever applies that day). */
export function ukLocal(day: string, hm: string): Date {
  const guess = new Date(`${day}T${hm}:00Z`);
  const shown = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(guess);
  const [h, m] = shown.split(":").map(Number);
  const [wh, wm] = hm.split(":").map(Number);
  let diff = (h * 60 + m) - (wh * 60 + wm);
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return new Date(guess.getTime() - diff * 60e3);
}
