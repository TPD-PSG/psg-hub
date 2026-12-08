// Availability checks from a crew booking (8 Dec 2026, Toby): the rules, with no server imports so the
// tests can check them. People are asked about a role's days; they answer day by day.
import type { PlanContent } from "./crewPlanCore.ts";

export const MAX_ASK = 60; // people asked in one go

const readList = (raw: string | null | undefined): string[] | null => {
  if (raw == null) return null;
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
};
export const readDayIds = (raw: string | null | undefined) => readList(raw) ?? [];
export const readFree = (raw: string | null | undefined) => readList(raw);

/** The days they say they can do: only days they were asked about, in plan order. */
export function cleanFree(asked: string[], raw: unknown): { data: string[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Tick the days you can do (or none)" };
  const want = new Set(raw.filter((x): x is string => typeof x === "string"));
  return { data: asked.filter(d => want.has(d)) };
}

/** An answer in words for the page and the PM: "Free all 3 days", "Free Mon 4 May, Tue 5 May", "Can't do any". */
export function answerWords(content: PlanContent, asked: string[], free: string[] | null, dayWord: (iso: string) => string) {
  if (free == null) return "Asked, no answer yet";
  if (!free.length) return "Can't do any of the days";
  if (free.length === asked.length) return asked.length === 1 ? "Free" : `Free all ${asked.length} days`;
  const dates = content.days.filter(d => free.includes(d.id)).map(d => (d.date ? dayWord(d.date) : d.label || "a day"));
  return `Free ${dates.join(", ")}`;
}

/** For the picker: what they said, as dates. */
export type AvailView = { asked: string[]; free: string[] | null; answeredAt: string | null; note: string | null; sentAt: string };
