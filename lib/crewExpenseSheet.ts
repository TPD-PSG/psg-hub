// Crew expenses stage 3 (6 Dec 2026): the expenses sheet for one job number, laid out like Crewing's
// Excel template: staff member, shift, train, mileage, expenses, total and recharge total (+2.5%).
// One row per person per shift; approved claims only. Free of the database and the "@/" alias so
// tests can check it.
import { recharge } from "./crewExpensesCore.ts";

export type SheetClaim = {
  crew: string; shift: string | null; date: string | null; kind: string; amount: number;
  fromPlace?: string | null; toPlace?: string | null; miles?: number | null; returnTrip?: boolean; mileRate?: number | null;
  job?: { role: string; date: string } | null; status: string;
};
export type SheetRow = { crew: string; shift: string; train: number; mileage: number; mileageNote: string; other: number; total: number; recharge: number };
export type Sheet = { rows: SheetRow[]; totals: { train: number; mileage: number; other: number; total: number; recharge: number } };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** "Home to LE1 (179 miles/way) Return", as Crewing write it. */
export function mileageNote(c: SheetClaim): string {
  if (c.kind !== "mileage") return "";
  const way = c.miles ? ` (${c.miles} miles/way)` : "";
  return `${c.fromPlace ?? "?"} to ${c.toPlace ?? "?"}${way}${c.returnTrip ? " Return" : ""}`;
}

/** The sheet: approved claims, a row per person and shift (in the order they come), with totals. */
export function expenseSheet(claims: SheetClaim[], rechargePct: number): Sheet {
  const rows = new Map<string, SheetRow>();
  for (const c of claims.filter(x => x.status === "approved")) {
    const shift = c.shift?.trim() || c.job?.role || "";
    const key = `${c.crew}\u0000${shift.toLowerCase()}`;
    const row = rows.get(key) ?? { crew: c.crew, shift, train: 0, mileage: 0, mileageNote: "", other: 0, total: 0, recharge: 0 };
    if (c.kind === "train") row.train = r2(row.train + c.amount);
    else if (c.kind === "mileage") { row.mileage = r2(row.mileage + c.amount); row.mileageNote = [row.mileageNote, mileageNote(c)].filter(Boolean).join("; "); }
    else row.other = r2(row.other + c.amount);
    row.total = r2(row.train + row.mileage + row.other);
    row.recharge = recharge(row.total, rechargePct);
    rows.set(key, row);
  }
  const list = [...rows.values()];
  const sum = (k: "train" | "mileage" | "other" | "total") => r2(list.reduce((s, r) => s + r[k], 0));
  const total = sum("total");
  return { rows: list, totals: { train: sum("train"), mileage: sum("mileage"), other: sum("other"), total, recharge: recharge(total, rechargePct) } };
}

/** Which way an approved claim goes on the client's bill: travel and stay on its hire, else a sales invoice. */
export type HireCostKind = "travel" | "mileage" | "expense";
export const HIRE_COST_KIND: Record<string, HireCostKind> = { train: "travel", mileage: "mileage", other: "expense" };
