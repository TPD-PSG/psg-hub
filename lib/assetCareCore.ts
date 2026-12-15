// Assets stage 7 (15 Dec 2026): repairs, disposals and lost or stolen kit, the plain rules.
export const REPAIR_STATUS = { open: "Reported", with_fixer: "Being fixed", fixed: "Fixed", cant_fix: "Can't be fixed" } as const;
export type RepairStatus = keyof typeof REPAIR_STATUS;
export const isRepairStatus = (s: unknown): s is RepairStatus => typeof s === "string" && s in REPAIR_STATUS;
export const repairOpen = (s: string) => s === "open" || s === "with_fixer";

export const DISPOSAL_METHODS = { sell: "Sell", scrap: "Scrap", recycle: "Recycle", write_off: "Write off" } as const;
export type DisposalMethod = keyof typeof DISPOSAL_METHODS;
export const LOSS_KINDS = { lost: "Lost", stolen: "Stolen" } as const;
export const BREACH = { reportable: "Reportable: tell the ICO", not_reportable: "Not reportable" } as const;
export const BREACH_HOURS = 72;

export class CareInputError extends Error {}

const txt = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
const money = (v: unknown) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[£,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > 1e7) throw new CareInputError("That isn't a sum of money");
  return Math.round(n * 100) / 100;
};
const when = (v: unknown, now: Date) => {
  if (v == null || v === "") return now;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) throw new CareInputError("Dates are day, month and year");
  const d = new Date(v.length === 10 ? `${v}T12:00:00Z` : v);
  if (Number.isNaN(d.getTime())) throw new CareInputError("Dates are day, month and year");
  if (d.getTime() > now.getTime() + 864e5) throw new CareInputError("That's in the future");
  return d;
};

/** In warranty on `day` (warranty end is the last day it covers). */
export const inWarranty = (warrantyEnd: Date | string | null | undefined, day = new Date()) =>
  !!warrantyEnd && new Date(warrantyEnd).getTime() >= Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());

export function parseRepair(b: Record<string, unknown>) {
  const fault = txt(b.fault, 1000);
  if (!fault) throw new CareInputError("Say what's wrong with it");
  return { fault, fixer: txt(b.fixer, 120), notes: txt(b.notes, 2000), warrantyClaim: b.warrantyClaim === true, cost: money(b.cost) };
}

export function parseRepairChange(b: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  if (b.status !== undefined) { if (!isRepairStatus(b.status)) throw new CareInputError("Pick where the repair is up to"); out.status = b.status; }
  if (b.fixer !== undefined) out.fixer = txt(b.fixer, 120);
  if (b.notes !== undefined) out.notes = txt(b.notes, 2000);
  if (b.cost !== undefined) out.cost = money(b.cost);
  if (b.warrantyClaim !== undefined) out.warrantyClaim = b.warrantyClaim === true;
  return out;
}

export function parseDisposal(b: Record<string, unknown>) {
  const method = b.method;
  if (typeof method !== "string" || !(method in DISPOSAL_METHODS)) throw new CareInputError("Pick sell, scrap, recycle or write off");
  const reason = txt(b.reason, 1000);
  if (!reason) throw new CareInputError("Give the reason");
  const recycler = txt(b.recycler, 160);
  if ((method === "recycle" || method === "scrap") && !recycler) throw new CareInputError("Who's taking it? (the recycler or scrap dealer)");
  return { method: method as DisposalMethod, reason, recycler, saleValue: method === "sell" ? money(b.saleValue) : null };
}

/** IT kit can hold data: it needs a data-wipe certificate before it goes. */
export const needsWipe = (type: string) => type === "it";

export function parseLoss(b: Record<string, unknown>, now = new Date()) {
  const kind = b.kind;
  if (kind !== "lost" && kind !== "stolen") throw new CareInputError("Lost or stolen?");
  const details = txt(b.details, 2000);
  if (!details) throw new CareInputError("Say what happened");
  if (typeof b.personalData !== "boolean") throw new CareInputError("Say whether personal data could have been on it");
  return { kind, details, happenedAt: when(b.happenedAt, now), place: txt(b.place, 200), personalData: b.personalData, policeRef: txt(b.policeRef, 80) };
}

/** When the breach decision is due: 72 hours after it was reported. */
export const breachDue = (reportedAt: Date | string) => new Date(new Date(reportedAt).getTime() + BREACH_HOURS * 3600e3);

/** What's still to do on a lost or stolen report. */
export function lossSteps(l: { kind: string; personalData: boolean; lockedAt: Date | string | null; accessCutAt: Date | string | null; breach: string | null; policeRef: string | null; insuranceRef: string | null }, isIt: boolean) {
  return [
    ...(isIt ? [{ key: "locked", label: "Locked and wiped remotely", done: !!l.lockedAt }, { key: "access", label: "Microsoft 365 and Hub access cut", done: !!l.accessCutAt }] : []),
    ...(l.personalData ? [{ key: "breach", label: "Data breach decision (within 72 hours)", done: !!l.breach }] : []),
    ...(l.kind === "stolen" ? [{ key: "police", label: "Police crime reference", done: !!l.policeRef }] : []),
    { key: "insurance", label: "Insurance claim (or no claim)", done: !!l.insuranceRef },
  ];
}

/** On the insurance list: anything not disposed of and not lost or stolen. */
export const onInsurance = (status: string) => status !== "disposed" && status !== "lost";
