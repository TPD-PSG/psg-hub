// Events › Set up (stage 1.5b, 19 Dec 2026): what's set once for every event, kept in the Setting table:
//   events.rules    sections per event type, and who sees what (lib/eventsCore EventsRules)
//   events.targets  the events team's revenue target per year { "2027": 500000 }
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { cleanRules, WON_STATUSES, type EventsRules } from "@/lib/eventsCore";

const RULES = "events.rules", TARGETS = "events.targets";

export async function eventsRules(): Promise<EventsRules> {
  const row = await prisma.setting.findUnique({ where: { key: RULES } });
  return row ? cleanRules(safeJson(row.value, {})) : {};
}
export async function saveEventsRules(rules: EventsRules) {
  const value = JSON.stringify(rules);
  await prisma.setting.upsert({ where: { key: RULES }, create: { key: RULES, value }, update: { value } });
}

export async function eventsTargets(): Promise<Record<string, number>> {
  const row = await prisma.setting.findUnique({ where: { key: TARGETS } });
  const raw = row ? safeJson<Record<string, unknown>>(row.value, {}) : {};
  return Object.fromEntries(Object.entries(raw).filter(([y, a]) => /^\d{4}$/.test(y) && typeof a === "number" && a > 0)) as Record<string, number>;
}
export async function saveEventsTarget(year: number, amount: number | null) {
  const all = await eventsTargets();
  if (amount && amount > 0) all[String(year)] = amount; else delete all[String(year)];
  const value = JSON.stringify(all);
  await prisma.setting.upsert({ where: { key: TARGETS }, create: { key: TARGETS, value }, update: { value } });
}

/** The year Home and BD show for the events team: this year, or next year from October (when it's being booked). */
export const eventsFocusYear = (now = new Date()) => now.getUTCFullYear() + (now.getUTCMonth() >= 9 ? 1 : 0);

/** The events team's year, across every event (for Home and BD, not one person's list). */
export async function eventsTeamYear(year: number, now = new Date()) {
  const [rows, targets] = await Promise.all([
    prisma.eventRecord.findMany({
      where: { status: { not: "cancelled" }, production: { archived: false } },
      select: { id: true, status: true, value: true, liveStart: true, liveEnd: true, production: { select: { startDate: true, endDate: true } } },
    }),
    eventsTargets(),
  ]);
  const when = (e: (typeof rows)[number]) => e.liveStart ?? e.production.startDate;
  const inYear = rows.filter(e => when(e)?.getUTCFullYear() === year);
  const won = inYear.filter(e => WON_STATUSES.includes(e.status));
  const pencilled = inYear.filter(e => e.status === "pencilled");
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()), in14 = today + 14 * 86400e3;
  const ends = (e: (typeof rows)[number]) => (e.production.endDate ?? e.liveEnd ?? when(e))?.getTime() ?? -Infinity;
  const live = rows.filter(e => e.status !== "closed" && WON_STATUSES.includes(e.status) && ends(e) >= today);
  const next14 = rows.filter(e => { const s = (e.production.startDate ?? e.liveStart)?.getTime(); return s != null && s >= today && s <= in14; });
  return {
    year, target: targets[String(year)] ?? null,
    revenue: won.reduce((s, e) => s + (e.value ?? 0), 0), confirmed: won.length,
    pipeline: pencilled.reduce((s, e) => s + (e.value ?? 0), 0), pipelineCount: pencilled.length,
    live: live.length, next14: next14.length,
  };
}
