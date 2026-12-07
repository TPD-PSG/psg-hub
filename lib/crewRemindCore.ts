// Replacing TeamTrack, stage 1d (7 Dec 2026): which crew tickets, insurance and passports need a reminder
// today: 60, 30 and 0 days before they run out (as the company compliance register does), then a Monday
// nudge while overdue. Each reminder carries its stage in the link so it's only ever sent once.
// No database here, so the tests use it directly.

export const CREW_REMIND_DAYS = [60, 30, 0];

/** review: a date something is due to be looked at again (IR35, stage 4a), not a document running out. */
export type Expiring = { crewId: number; crewName: string; what: string; expiresAt: Date; ref: string; review?: boolean };
export type CrewReminder = { title: string; body: string; link: string; key: string };

const ukDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const stageFor = (left: number) => [...CREW_REMIND_DAYS].sort((a, b) => a - b).find(t => left <= t) ?? null;

export function crewReminders(items: Expiring[], now: Date, isMonday: boolean): CrewReminder[] {
  const today = ukDay(now);
  const out: CrewReminder[] = [];
  for (const it of items) {
    const left = daysBetween(today, it.expiresAt.toISOString().slice(0, 10));
    const stage = left < 0 ? (isMonday ? `late-${today}` : null) : stageFor(left);
    if (stage === null) continue;
    const when = it.review
      ? (left < 0 ? "overdue" : left === 0 ? "due today" : left === 1 ? "due tomorrow" : `due in ${left} days`)
      : (left < 0 ? "ran out" : left === 0 ? "runs out today" : left === 1 ? "runs out tomorrow" : `runs out in ${left} days`);
    out.push({
      title: `${it.crewName}: ${it.what} ${when}`.slice(0, 200),
      body: it.review ? "Review it on their profile, under Rates and IR35." : left < 0 ? "Until it's renewed, don't book them for work that needs it." : "Ask them for the new one and add it to their profile.",
      link: `/crew/${it.crewId}?x=${it.ref}&r=${stage}`,
      key: `crew-expiry-${it.ref}`,
    });
  }
  return out;
}
