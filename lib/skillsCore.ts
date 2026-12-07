// Crew skill ratings (7 Dec 2026, like TeamTrack). One skill list for the whole platform, in groups.
// Each person is rated per skill: No, Basic, Good, Very Good, Expert. Not rated counts as No.
// Crew grade themselves when they sign up; those self-grades are shown, never used for booking,
// until a crew admin accepts them. No database here, so the tests use it directly.

export const LEVELS = ["No", "Basic", "Good", "Very Good", "Expert"] as const;
export type Level = 0 | 1 | 2 | 3 | 4;
export const MAX_LEVEL = 4;

export const levelName = (n: number | null | undefined) => LEVELS[n != null && n >= 0 && n <= MAX_LEVEL ? n : 0];
export const isLevel = (v: unknown): v is Level => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_LEVEL;

/** A level from a number or its name ("very good"); null when it's neither. Blank is No. */
export function readLevel(v: unknown): Level | null {
  if (isLevel(v)) return v;
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t) return 0;
  const i = LEVELS.findIndex(l => l.toLowerCase() === t);
  return i >= 0 ? (i as Level) : null;
}

/** Self-grades as stored (JSON { skillId: level }), keeping only real skills and levels above No. */
export function readGrades(json: string | null | undefined, skillIds?: Set<number>): Record<number, Level> {
  let o: unknown;
  try { o = JSON.parse(json || "{}"); } catch { return {}; }
  if (!o || typeof o !== "object" || Array.isArray(o)) return {};
  const out: Record<number, Level> = {};
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    const id = Number(k), lv = readLevel(v);
    if (Number.isInteger(id) && id > 0 && lv && (!skillIds || skillIds.has(id))) out[id] = lv;
  }
  return out;
}

/** Grades sent from a form: the same rules, or an error for anything that isn't a level. */
export function cleanGrades(input: unknown, skillIds: Set<number>): Record<number, Level> | { error: string } {
  if (input == null) return {};
  if (typeof input !== "object" || Array.isArray(input)) return { error: "Send grades as { skill: level }" };
  const out: Record<number, Level> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const id = Number(k), lv = readLevel(v);
    if (!skillIds.has(id)) return { error: "That skill isn't on the list" };
    if (lv === null) return { error: "Grades are No, Basic, Good, Very Good or Expert" };
    if (lv) out[id] = lv;
  }
  return out;
}

/** Whether a rating meets a shift's minimum (that level or above; not rated is No). */
export const meets = (level: number | null | undefined, min: number) => (level ?? 0) >= min;

/** The count a group header shows, like TeamTrack's "5/7": skills rated above No out of the group's skills. */
export function groupCount(skillIds: number[], levels: Record<number, number>) {
  return { rated: skillIds.filter(id => (levels[id] ?? 0) > 0).length, of: skillIds.length };
}

/** "Lighting Crew: rated Basic, this shift needs Good or above" */
export const skillGapLine = (skill: string, level: number, min: number) => `${skill}: rated ${levelName(level)}, this shift needs ${levelName(min)} or above`;

export const cleanName = (v: unknown, max = 60) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
