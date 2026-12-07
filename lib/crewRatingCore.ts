// Replacing TeamTrack, stage 5d (7 Dec 2026): rating crew after a job. Toby (gap check, question 11):
// the PM and the crew chief rate, 5 levels; only directors and PMs with the Crew permission see
// ratings; crew chiefs can't see them (they see only what they gave). No database here, so the tests
// use it directly.

export const RATING_LEVELS = [
  { score: 1, label: "Poor" },
  { score: 2, label: "Below what we need" },
  { score: 3, label: "Good" },
  { score: 4, label: "Very good" },
  { score: 5, label: "Excellent" },
] as const;

export const ratingLabel = (n: number) => RATING_LEVELS.find(l => l.score === n)?.label ?? "";

/** Picks that can be rated: they were booked and sent, not people who said no or were let go. */
export const RATEABLE = ["confirmed", "sheet_sent", "times_confirmed"];

/** A rating as sent: a whole score 1 to 5 and an optional note (at most 500 characters). */
export function readRating(b: unknown): { score: number; note: string | null } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const score = Number(o.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) return { error: "Pick a rating from 1 to 5" };
  const note = typeof o.note === "string" ? o.note.trim().replace(/\s+/g, " ").slice(0, 500) : "";
  return { score, note: note || null };
}

/** Someone's average over their ratings, to one decimal place; null with none. */
export function averageOf(scores: number[]) {
  if (!scores.length) return null;
  return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
}

/** "★ 4.2 (5)" for the picker and the directory. */
export const ratingBadge = (avg: number | null, count: number) => (avg == null ? "" : `★ ${avg.toFixed(1)} (${count})`);
