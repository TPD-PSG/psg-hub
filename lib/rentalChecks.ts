// The rules for inspections on rental kit (3 Dec 2026), with no database: what each check is called,
// when it's next due, and where a unit stands on it. Used by lib/rentalRepairs and the tests.

export const CHECK_KINDS = { pat: "PAT test", loler: "LOLER examination", visual: "Visual inspection", service: "Service", calibration: "Calibration", other: "Other" } as const;
export type CheckKind = keyof typeof CHECK_KINDS;
export const checkName = (c: { kind: string; label: string | null }) => (c.kind === "other" ? c.label || "Other check" : `${CHECK_KINDS[c.kind as CheckKind] ?? c.kind}${c.label ? ` (${c.label})` : ""}`);

export const REPAIR_SOURCE = { checkin: "Came back damaged", inspection: "Failed an inspection", manual: "Reported" } as const;

const DAY = 86400000;
export const today = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };
/** doneAt + months, at midnight UTC */
export function addMonths(d: Date, months: number) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate()));
  return x;
}

export type CheckState = { checkId: number; name: string; kind: string; intervalMonths: number; lastDone: Date | null; passed: boolean | null; nextDue: Date | null; doneBy: string | null;
  state: "ok" | "soon" | "overdue" | "never" | "failed" };

/** Where one unit stands on one check, from its latest result. Due within 30 days = "soon". */
export function stateOf(last: { doneAt: Date; passed: boolean; nextDue: Date | null; doneBy?: string } | null, now = today()): CheckState["state"] {
  if (!last) return "never";
  if (!last.passed) return "failed";
  if (!last.nextDue) return "ok";
  if (last.nextDue < now) return "overdue";
  return last.nextDue.getTime() - now.getTime() <= 30 * DAY ? "soon" : "ok";
}
