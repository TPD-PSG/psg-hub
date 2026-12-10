// Group Health & Safety (build plan, 10 Dec 2026): the plain rules, shared by routes, pages and tests.
// Risk = likelihood (1–5) × severity (1–5), before and after the control measures. The bands are a
// Hub setting (hs_bands); the default is the group scale on the mock-ups: Low 1–6, Medium 8–12,
// High 15–16 and Very high 20–25.

export type Bands = { lowMax: number; mediumMax: number; highMax: number };
export const DEFAULT_BANDS: Bands = { lowMax: 6, mediumMax: 12, highMax: 16 };
export const BANDS_SETTING = "hs_bands";

export type Band = "low" | "medium" | "high" | "very_high";
export const BAND_LABEL: Record<Band, string> = { low: "Low", medium: "Medium", high: "High", very_high: "High" };
export const BAND_MEANS: Record<Band, string> = {
  low: "Manage by routine procedures",
  medium: "Action plan required",
  high: "Act now",
  very_high: "Act now",
};
// The colours on the TWS assessments and the mock-ups (text colour chosen to read on each)
export const BAND_COLOUR: Record<Band, { bg: string; fg: string }> = {
  low: { bg: "#00C853", fg: "#0A1A0F" },
  medium: { bg: "#FFFF00", fg: "#1A1A1A" },
  high: { bg: "#FF9900", fg: "#1A1A1A" },
  very_high: { bg: "#FF0000", fg: "#FFFFFF" },
};

/** Bands read from the setting, falling back to the default if it's missing or doesn't make sense. */
export function parseBands(value: string | null | undefined): Bands {
  try {
    const v = JSON.parse(value ?? "");
    const b = { lowMax: Number(v.lowMax), mediumMax: Number(v.mediumMax), highMax: Number(v.highMax) };
    if ([b.lowMax, b.mediumMax, b.highMax].every(n => Number.isInteger(n) && n >= 1 && n < 25) && b.lowMax < b.mediumMax && b.mediumMax < b.highMax) return b;
  } catch { /* fall through */ }
  return DEFAULT_BANDS;
}

export const validScore = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;

export function bandOf(score: number, bands: Bands = DEFAULT_BANDS): Band {
  if (score <= bands.lowMax) return "low";
  if (score <= bands.mediumMax) return "medium";
  if (score <= bands.highMax) return "high";
  return "very_high";
}
export const isHigh = (b: Band) => b === "high" || b === "very_high";

// The scores a 5 × 5 grid can give (no 7, 11, 13…), so a band's range reads as on the TWS key: Medium 8–12
export const SCORES = [...new Set([1, 2, 3, 4, 5].flatMap(l => [1, 2, 3, 4, 5].map(s => l * s)))].sort((a, b) => a - b);
/** The lowest score a band can actually hold above the band below it. */
export const firstScoreAbove = (n: number) => SCORES.find(x => x > n) ?? 25;

type HazardScores = { likelihood: number; severity: number; revisedLikelihood: number | null; revisedSeverity: number | null };
/** Where a hazard sits after the control measures (its first scores if it hasn't been re-scored). */
export function residual(h: HazardScores): { likelihood: number; severity: number; score: number } {
  const likelihood = h.revisedLikelihood ?? h.likelihood, severity = h.revisedSeverity ?? h.severity;
  return { likelihood, severity, score: likelihood * severity };
}

/** The 5 × 5 heat map: how many hazards sit in each square after controls. grid[likelihood-1][severity-1]. */
export function heatMap(hazards: HazardScores[]): number[][] {
  const grid = Array.from({ length: 5 }, () => Array(5).fill(0) as number[]);
  for (const h of hazards) {
    const r = residual(h);
    if (validScore(r.likelihood) && validScore(r.severity)) grid[r.likelihood - 1][r.severity - 1]++;
  }
  return grid;
}

export const COMPANY_CODES = ["PSG", "REN", "TWS", "STO"] as const;

// Overview windows (build plan): incidents in the last 90 days, tickets expiring within 60, checks due within 7
export const INCIDENT_DAYS = 90;
export const TICKET_DAYS = 60;
export const CHECK_DAYS = 7;
export const COMING_UP_DAYS = 60;

const DAY = 86400e3;
/** A risk assessment is in date when it's current and its review date hasn't passed (no date = in date). */
export function raInDate(ra: { status: string; reviewDue: Date | string | null }, now = new Date()): boolean {
  return ra.status === "current" && (!ra.reviewDue || new Date(ra.reviewDue).getTime() >= startOfDay(now).getTime());
}
export function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export const daysFrom = (now: Date, days: number) => new Date(now.getTime() + days * DAY);
