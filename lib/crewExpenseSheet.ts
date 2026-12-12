// Crew expenses stage 3 (6 Dec 2026): the expenses sheet for one job number, laid out like Crewing's
// Excel template ("STAFF EXPENSES Sheet Template.xlsx"): staff member, shift, train, mileage, expenses,
// total and recharge total (+2.5%). Each column has what it was (e.g. "Home to LE1 (179 Miles/way)
// Return") over the amount, as Crewing write them.
// One row per person per shift; approved claims only. Free of the database and the "@/" alias so
// tests can check it.
import { chargeOf, recharge } from "./crewExpensesCore.ts";

export type SheetClaim = {
  crew: string; shift: string | null; date?: string | null; kind: string; amount: number; description?: string | null;
  fromPlace?: string | null; toPlace?: string | null; miles?: number | null; returnTrip?: boolean; mileRate?: number | null;
  fromCode?: string | null; toCode?: string | null; // postcode areas, e.g. SW19 (11 Dec 2026)
  job?: { role: string; date: string } | null; status: string;
};
/** One job number's claims, for its sheet. */
export type SheetGroup = { project: string | null; for: string | null; items: SheetClaim[] };
/** "STAFF EXPENSES CR-26-428 CURIOUS - York.pdf" */
export const sheetFileName = (g: SheetGroup, ext: string) => `STAFF EXPENSES ${g.project ?? "no job number"}${g.for ? ` ${g.for}` : ""}.${ext}`.replace(/[\\/:*?"<>|]/g, "-");

export type SheetRow = {
  crew: string; shift: string; train: number; trainNote: string; mileage: number; mileageNote: string; other: number; otherNote: string;
  total: number; recharge: number;
  /** The mileage worked out as on the sheet, e.g. "(179*2)*0.55" (for the Excel copy's formula) */
  mileageSum: string;
};
export type Sheet = { rows: SheetRow[]; totals: { train: number; mileage: number; other: number; total: number; recharge: number } };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** "Home (SW19) to York (YO1) (179 Miles/way) Return", as Crewing write it, with each place's postcode area when known. */
export function mileageNote(c: SheetClaim): string {
  if (c.kind !== "mileage") return "";
  const way = c.miles ? ` (${c.miles} Miles/way)` : "";
  const at = (place: string | null | undefined, code: string | null | undefined) => `${place ?? "?"}${code ? ` (${code})` : ""}`;
  return `${at(c.fromPlace, c.fromCode)} to ${at(c.toPlace, c.toCode)}${way}${c.returnTrip ? "\nReturn" : ""}`;
}

/** The sheet: approved claims, a row per person and shift (in the order they come), with totals. */
export function expenseSheet(claims: SheetClaim[], rechargePct: number): Sheet {
  const rows = new Map<string, SheetRow>();
  for (const c of claims.filter(x => x.status === "approved")) {
    const shift = c.shift?.trim() || c.job?.role || "";
    const key = `${c.crew}\u0000${shift.toLowerCase()}`;
    const row = rows.get(key) ?? { crew: c.crew, shift, train: 0, trainNote: "", mileage: 0, mileageNote: "", mileageSum: "", other: 0, otherNote: "", total: 0, recharge: 0 };
    const add = (note: string, more: string) => [note, more].filter(Boolean).join("\n");
    if (c.kind === "train") { row.train = r2(row.train + c.amount); row.trainNote = add(row.trainNote, c.description?.trim() ?? ""); }
    else if (c.kind === "mileage") {
      // at the Hub's rate, as charged (a freelancer's invoice may have had less: 11 Dec 2026)
      row.mileage = r2(row.mileage + chargeOf({ ...c, amount: c.amount })); row.mileageNote = add(row.mileageNote, mileageNote(c));
      const sum = c.miles && c.mileRate ? `(${c.miles}${c.returnTrip ? "*2" : ""})*${c.mileRate}` : String(c.amount);
      row.mileageSum = row.mileageSum ? `${row.mileageSum}+${sum}` : sum;
    }
    else { row.other = r2(row.other + c.amount); row.otherNote = add(row.otherNote, c.description?.trim() ?? ""); }
    row.total = r2(row.train + row.mileage + row.other);
    row.recharge = recharge(row.total, rechargePct);
    rows.set(key, row);
  }
  const list = [...rows.values()];
  const sum = (k: "train" | "mileage" | "other" | "total") => r2(list.reduce((s, r) => s + r[k], 0));
  const total = sum("total");
  // The recharge total adds up the rows' recharges, as the sheet's =SUM(G…) does
  return { rows: list, totals: { train: sum("train"), mileage: sum("mileage"), other: sum("other"), total, recharge: r2(list.reduce((s, r) => s + r.recharge, 0)) } };
}

/** Which way an approved claim goes on the client's bill: travel and stay on its hire, else a sales invoice. */
export type HireCostKind = "travel" | "mileage" | "expense";
export const HIRE_COST_KIND: Record<string, HireCostKind> = { train: "travel", mileage: "mileage", other: "expense" };
