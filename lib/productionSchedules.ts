// Production schedules (11 Dec 2026): reading them out for the page, and what a new one starts from.
import { prisma } from "./prisma";
import { cleanColumns, readJson, standardColumns, STANDARD_NOTES, type ScheduleColumn, type ScheduleRow } from "./scheduleGrid.ts";

const DAY = 86_400_000;
/** A typed date as midnight UTC, or null. */
export function dayOf(v: unknown): Date | null {
  const m = String(v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}
export const nextDay = (d: Date) => new Date(d.getTime() + DAY);

export const SCHEDULE_INCLUDE = {
  days: { orderBy: { date: "asc" as const } },
  sends: { orderBy: { sentAt: "desc" as const }, take: 1, select: { sentAt: true, version: true, sentByName: true, recipients: true, failed: true } },
};

type Raw = {
  id: number; productionId: number; name: string; venue: string | null; managerName: string | null; version: number; headerNotes: string | null; columns: string;
  sentAt: Date | null; changedAt: Date | null; createdAt: Date; updatedAt: Date;
  days: { id: number; date: Date; noCalls: boolean; label: string | null; rows: string; extra: string | null }[];
  sends: { sentAt: Date; version: number; sentByName: string | null; recipients: string; failed: string | null }[];
};

export function shapeSchedule(s: Raw) {
  const last = s.sends[0];
  const changedSinceSent = !!(s.sentAt && s.changedAt && s.changedAt > s.sentAt);
  return {
    id: s.id, name: s.name, venue: s.venue, managerName: s.managerName, version: s.version, headerNotes: s.headerNotes,
    columns: readJson<ScheduleColumn[]>(s.columns, []),
    sentAt: s.sentAt, changedSinceSent,
    // The version the next send goes out as: the same again if nothing changed since
    nextVersion: changedSinceSent ? s.version + 1 : s.version,
    lastSend: last ? { sentAt: last.sentAt, version: last.version, by: last.sentByName, count: readJson<unknown[]>(last.recipients, []).length, failed: readJson<unknown[]>(last.failed, []).length } : null,
    days: s.days.map(d => ({ id: d.id, date: d.date.toISOString().slice(0, 10), noCalls: d.noCalls, label: d.label, rows: readJson<ScheduleRow[]>(d.rows, []), extra: d.extra })),
  };
}
export type ScheduleView = ReturnType<typeof shapeSchedule>;

/** A new schedule takes its columns and notes from the show's latest one, else PSG's standard set. */
export async function startingPoint(productionId: number) {
  const last = await prisma.productionSchedule.findFirst({ where: { productionId }, orderBy: { createdAt: "desc" }, select: { columns: true, headerNotes: true, managerName: true } });
  const cols = last ? cleanColumns(readJson(last.columns, [])) : null;
  return {
    columns: cols?.length ? cols : standardColumns(),
    headerNotes: last ? last.headerNotes : STANDARD_NOTES,
    managerName: last?.managerName ?? null,
  };
}

/** Something on the schedule changed: one already sent shows "changed since sent". */
export function touchSchedule(id: number) {
  return prisma.productionSchedule.update({ where: { id }, data: { changedAt: new Date() } });
}
