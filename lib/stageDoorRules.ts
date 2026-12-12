// The Stage Door feed's pure rules (no database), so tests can load them directly. lib/stageDoorFeed.ts
export const teamCompanies = () =>
  (process.env.STAGE_DOOR_TEAM_COMPANIES ?? "tws").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

/** Words that mark a crewing job as being at a Stage Door site (TWS, PSG Storage, PSG Stoke). Case doesn't matter. */
export const sitePlaces = () =>
  (process.env.STAGE_DOOR_SITE_PLACES ?? "ST4 7AW,Cockshute,The Workshop Stoke,TWS,PSG Storage,PSG Stoke")
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

/** Whether any of a job's place texts names a Stage Door site. Short words (TWS) must match as a whole word. */
export function atSite(texts: (string | null | undefined)[], places = sitePlaces()): boolean {
  const hay = texts.filter(Boolean).join(" \n ").toLowerCase();
  if (!hay) return false;
  return places.some(w => (w.length <= 4 ? new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(hay) : hay.includes(w)));
}

/** The stretches of days a crew job covers: its own day, or each part of a run of days from a staffing coster. */
export function jobStretches(job: { date: Date; runDays: string | null }): { first: Date; last: Date }[] {
  try {
    const run = JSON.parse(job.runDays ?? "[]") as { date?: string; days?: number }[];
    const parts = run
      .filter(r => r?.date && !Number.isNaN(new Date(r.date).getTime()))
      .map(r => {
        const first = new Date(r.date!);
        return { first, last: new Date(first.getTime() + Math.max(0, Math.ceil(Number(r.days) || 1) - 1) * 86_400_000) };
      });
    if (parts.length) return parts;
  } catch { /* not a run */ }
  return [{ first: job.date, last: job.date }];
}

/** Whether a crew job has them working on a given day (midnight UTC), and when that stretch ends. */
export function bookedOn(job: { date: Date; runDays: string | null }, day: Date): Date | null {
  const t = day.getTime();
  const hit = jobStretches(job).find(p => p.first.getTime() <= t && t <= p.last.getTime());
  return hit ? hit.last : null;
}

/** Today in London, as midnight UTC (how the Hub stores booking dates). */
export function londonToday(now = new Date()): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Monday 00:00 UTC of this week, and the Sunday 23:59:59.999 after it. */
export function thisWeek(now = new Date()) {
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const sunday = new Date(monday.getTime() + 7 * 86_400_000 - 1);
  return { monday, sunday };
}

