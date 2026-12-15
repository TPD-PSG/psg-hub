// Assets stage 2 (15 Dec 2026): the plain rules for asset checks (PAT, service, guard, lifting…),
// shared by routes, pages and tests. The state of a check uses the same rule as TWS equipment checks:
// the last record decides (a fail stays failed until a later pass); due soon is within 30 days.
import { addMonths, checkState, DUE_SOON_DAYS, type CheckStatus } from "./equipmentCore.ts";

export { checkState, DUE_SOON_DAYS, type CheckStatus };

export const CHECK_KINDS = [
  ["pat", "PAT test", 12],
  ["service", "Service", 12],
  ["guard", "Guard and safety check", 3],
  ["thorough_exam", "Thorough examination (LOLER)", 6],
  ["inspection", "Inspection", 6],
  ["calibration", "Calibration", 12],
  ["other", "Other check", 12],
] as const;
export const KIND_LABEL: Record<string, string> = Object.fromEntries(CHECK_KINDS.map(([k, l]) => [k, l]));
export const isCheckKind = (k: unknown): k is string => typeof k === "string" && CHECK_KINDS.some(([v]) => v === k);
export const checkName = (c: { kind: string; label?: string | null }) => (c.kind === "other" ? c.label?.trim() || "Check" : c.label?.trim() ? `${KIND_LABEL[c.kind] ?? c.kind}: ${c.label.trim()}` : KIND_LABEL[c.kind] ?? c.kind);

/** What each type needs to start with (Assets › Checks › Types changes it). Vehicles' MOT and service stay in Night Run. */
export const DEFAULT_TYPE_CHECKS: Record<string, { kind: string; label?: string; intervalMonths: number }[]> = {
  it: [{ kind: "pat", intervalMonths: 24 }],
  machine: [{ kind: "service", intervalMonths: 12 }, { kind: "pat", intervalMonths: 12 }, { kind: "guard", intervalMonths: 3 }],
  power_tool: [{ kind: "pat", intervalMonths: 12 }],
  office: [],
  ppe: [{ kind: "inspection", intervalMonths: 6 }],
  vehicle: [],
  other: [],
};

export class CheckInputError extends Error {}

/** A check to add or change: kind, own name (for other) and months between. */
export function parseCheck(b: Record<string, unknown>): { kind: string; label: string; intervalMonths: number } {
  if (!isCheckKind(b.kind)) throw new CheckInputError("Pick a kind of check");
  const label = typeof b.label === "string" ? b.label.trim().slice(0, 80) : "";
  if (b.kind === "other" && !label) throw new CheckInputError("Name the check");
  const n = Number(b.intervalMonths);
  if (!Number.isInteger(n) || n < 1 || n > 120) throw new CheckInputError("How often: 1 to 120 months");
  return { kind: b.kind, label, intervalMonths: n };
}

/** A result: pass or fail, the day it was done (not in the future), who did it. Next due on a pass. */
export function parseRecord(b: Record<string, unknown>, intervalMonths: number, now = new Date()) {
  if (typeof b.passed !== "boolean") throw new CheckInputError("Did it pass or fail?");
  const s = typeof b.doneAt === "string" ? b.doneAt : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new CheckInputError("When was it done?");
  const doneAt = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(doneAt.getTime()) || doneAt.getTime() > now.getTime() + 86400e3) throw new CheckInputError("The date it was done can't be in the future");
  const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
  const notes = text(b.notes, 2000);
  if (!b.passed && !notes) throw new CheckInputError("Say what failed, so it can be put right");
  return { doneAt, passed: b.passed, doneBy: text(b.doneBy, 120), notes, nextDue: b.passed ? addMonths(doneAt, intervalMonths) : null };
}

export const STATUS_WORDS: Record<CheckStatus, string> = { failed: "Failed: don't use", overdue: "Overdue", due: "Due soon", never: "Needs its first record", ok: "OK" };
export const STATUS_ORDER: Record<CheckStatus, number> = { failed: 0, overdue: 1, due: 2, never: 3, ok: 4 };
/** Wanting someone to act: failed or overdue (the Waiting on you list). */
export const needsAction = (s: CheckStatus) => s === "failed" || s === "overdue";

/** Who gets an asset's overdue checks: that company's keepers, or every admin when none are named. */
export function keepersFor(entityId: number, keepers: Record<string, number[]>, admins: number[]): number[] {
  const k = keepers[String(entityId)] ?? [];
  return k.length ? k : admins;
}
export function parseKeepers(raw: string | null | undefined): Record<string, number[]> {
  try {
    const o = JSON.parse(raw ?? "{}");
    if (!o || typeof o !== "object") return {};
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x) && x > 0) : []]));
  } catch { return {}; }
}
