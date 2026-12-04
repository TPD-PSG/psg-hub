// Crew lines on a hire's quote (5 Dec 2026). A crew line is a charge that says what crew the quote
// prices: a role, how many people and how many days, charged (and paid) a day each. Its quantity is
// people × days. When the hire is confirmed, each crew line becomes a crew job to fill: one job for
// its people, over its days from the hire's (or its section's) first day. Shared by the server, the
// pages and the tests; no server imports.
import type { RunDay } from "./crewRun.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;
const daysWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Crew: 2 × Lighting technician, 3 days". Kept the same each time, so quote versions don't see a change. */
export const crewLineText = (role: string, people: number, days: number) => `Crew: ${people} × ${role}, ${daysWord(days)}`;

export const crewQuantity = (people: number, days: number) => r2(people * days);

export type CrewLineIn = { role: string; people: number; days: number };

/** Check a crew line's role, people and days (from a form or the API). */
export function crewLineFields(c: { crewRole?: unknown; crewPeople?: unknown; crewDays?: unknown }): CrewLineIn | { error: string } {
  const role = typeof c.crewRole === "string" ? c.crewRole.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  if (!role) return { error: "Say what the crew role is, e.g. Lighting technician" };
  const people = Number(c.crewPeople ?? 1);
  if (!Number.isInteger(people) || people < 1 || people > 200) return { error: `${role}: say how many people, from 1 to 200` };
  const days = Number(c.crewDays ?? 1);
  if (!isFinite(days) || days <= 0 || days > 60 || Math.round(days * 2) !== days * 2) return { error: `${role}: days are whole or half days, up to 60` };
  return { role, people, days };
}

/** A crew rate as a day's charge and pay: an hourly rate × its usual hours; a job rate as it is. */
export function crewLineFromRate(rate: { role: string; unit: string; hours: number | null; payRate: number | null; chargeRate: number | null }) {
  const per = (n: number | null) => (n == null ? null : rate.unit === "hour" ? (rate.hours ? r2(n * rate.hours) : null) : n);
  return { role: rate.role, unitPrice: per(rate.chargeRate), unitCost: per(rate.payRate) };
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * The days a crew line works, from its first day: one after another, the last a half day when it
 * ends in a half. One day gives null (a crew job on one date, no run).
 */
export function crewLineRun(firstDay: string, days: number): RunDay[] | null {
  if (days <= 1) return null;
  const run: RunDay[] = [];
  for (let i = 0, left = days; left > 0; i++, left -= 1) run.push({ label: `Day ${i + 1}`, date: addDays(firstDay, i), days: left >= 1 ? 1 : 0.5 });
  return run;
}

/** What one person is paid for a day of a crew job (by the hour: the rate × the hours). */
export const dayPay = (j: { payRate: number | null; payUnit: string; hours: number | null }) =>
  j.payRate == null ? null : r2(j.payUnit === "hour" ? j.payRate * (j.hours ?? 0) : j.payRate);
