// Import from Flex (8 Dec 2026): reading Flex's inventory export (CSV) into a workshop's stock list.
// Safe for the browser and for tests: no database here. The rules:
// - one stock item per Flex row, matched on a later import by the Flex barcode (ITEM_BARCODE);
// - the section is Flex's second group (the first is always the department, e.g. "Scenic Workshop"),
//   with Flex's trailing copy numbers dropped ("Bolts & Washers 2" → "Bolts & Washers");
// - £ each is Flex's Each Cost, else its purchase cost; 0 counts as no cost;
// - the stock level is Flex's QTY_OWNED, used only for new items (an item already in the Hub keeps its level);
// - virtual and discontinued items are skipped: they aren't stock on a shelf.
import { parseCsv } from "@/lib/teamtrackImportCore";

export type FlexRow = { line: number; code: string; name: string; section: string | null; quantity: number; unitCost: number | null; problems: string[] };
export type HubItem = { id: number; name: string; flexCode: string | null; section: string | null; unitCost: number | null; quantity: number; archived: boolean };
export type PlanRow = FlexRow & { action: "new" | "update" | "same"; itemId: number | null; matchedOn: "flex" | "name" | null; changes: string[]; data: { flexCode?: string; section?: string; unitCost?: number } };

const NEED = ["ITEM_NAME", "ITEM_BARCODE", "QTY_OWNED"];
/** Flex writes numbers with thousands commas ("1,934.00"). */
export const flexNumber = (v: string | undefined) => {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return String(v ?? "").trim() === "" || !isFinite(n) ? null : n;
};
export const cleanSection = (v: string | undefined) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().replace(/\s+\d+$/, "");
  return s ? s.slice(0, 40) : null;
};
const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function readFlex(text: string): { rows: FlexRow[]; skipped: { line: number; name: string; why: string }[] } | { error: string } {
  const all = parseCsv(text);
  const head = (all[0] ?? []).map(h => h.trim());
  if (!NEED.every(h => head.includes(h))) return { error: "That isn't a Flex inventory export: it needs the ITEM_NAME, ITEM_BARCODE and QTY_OWNED columns" };
  const col = (r: string[], h: string) => { const i = head.indexOf(h); return i < 0 ? "" : (r[i] ?? "").trim(); };
  const rows: FlexRow[] = [], skipped: { line: number; name: string; why: string }[] = [];
  const codes = new Set<string>();
  all.slice(1).forEach((r, i) => {
    const line = i + 2, name = col(r, "ITEM_NAME").replace(/\s+/g, " "), code = col(r, "ITEM_BARCODE");
    if (!name) return skipped.push({ line, name: "", why: "No item name" });
    if (col(r, "IS_VIRTUAL_ITEM") === "Y") return skipped.push({ line, name, why: "A virtual item in Flex, not stock" });
    if (col(r, "IS_DISCONTINUED") === "Y") return skipped.push({ line, name, why: "Discontinued in Flex" });
    if (!code) return skipped.push({ line, name, why: "No Flex barcode" });
    if (codes.has(code)) return skipped.push({ line, name, why: `Flex barcode ${code} is on an earlier row too` });
    codes.add(code);
    const problems: string[] = [];
    let quantity = flexNumber(col(r, "QTY_OWNED")) ?? 0;
    if (quantity < 0) { problems.push(`Flex has ${quantity} in stock: brought in as 0`); quantity = 0; }
    const each = flexNumber(col(r, "Each Cost")), bought = flexNumber(col(r, "ITEM_PURCHASE_COST"));
    const unitCost = each && each > 0 ? each : bought && bought > 0 ? bought : null;
    if (unitCost == null) problems.push("No cost in Flex");
    if (name.length > 120) problems.push("Name shortened to 120 characters");
    rows.push({ line, code: code.slice(0, 40), name: name.slice(0, 120), section: cleanSection(col(r, "GROUP2")), quantity, unitCost, problems });
  });
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(key(r.name), (seen.get(key(r.name)) ?? 0) + 1);
  for (const r of rows) if ((seen.get(key(r.name)) ?? 0) > 1) r.problems.push("Same name as another Flex item: both come in, kept apart by their Flex barcodes");
  return { rows, skipped };
}

/**
 * What importing would do. An item already in the Hub is found by its Flex barcode, else by the same
 * name (only if that name is on one item that hasn't come from Flex yet). Already there: only gaps are
 * filled (Flex barcode, section, £ each); its stock level and everything else stay as they are.
 */
export function planFlex(rows: FlexRow[], items: HubItem[]): PlanRow[] {
  const byCode = new Map(items.filter(i => i.flexCode).map(i => [i.flexCode!, i]));
  const byName = new Map<string, HubItem[]>();
  for (const i of items) if (!i.flexCode) byName.set(key(i.name), [...(byName.get(key(i.name)) ?? []), i]);
  const used = new Set<number>();
  return rows.map(r => {
    let hit = byCode.get(r.code) ?? null, on: PlanRow["matchedOn"] = hit ? "flex" : null;
    if (!hit) { const same = (byName.get(key(r.name)) ?? []).filter(i => !used.has(i.id)); if (same.length === 1) { hit = same[0]; on = "name"; } }
    if (!hit) return { ...r, action: "new" as const, itemId: null, matchedOn: null, changes: [], data: {} };
    used.add(hit.id);
    const data: PlanRow["data"] = {}, changes: string[] = [];
    if (!hit.flexCode) { data.flexCode = r.code; changes.push(`Flex barcode ${r.code}`); }
    if (!hit.section && r.section) { data.section = r.section; changes.push(`section ${r.section}`); }
    if (hit.unitCost == null && r.unitCost != null) { data.unitCost = r.unitCost; changes.push(`£${r.unitCost.toFixed(2)} each`); }
    const notes = [...r.problems];
    if (hit.archived) notes.push("Archived in the Hub: stays archived");
    if (hit.quantity !== r.quantity) notes.push(`Stock level left at ${hit.quantity} (Flex says ${r.quantity})`);
    return { ...r, problems: notes, action: changes.length ? ("update" as const) : ("same" as const), itemId: hit.id, matchedOn: on, changes, data };
  });
}

export function flexSummary(plan: PlanRow[], skipped: unknown[]) {
  return {
    rows: plan.length + skipped.length, new: plan.filter(p => p.action === "new").length, update: plan.filter(p => p.action === "update").length,
    same: plan.filter(p => p.action === "same").length, skipped: skipped.length, toCheck: plan.filter(p => p.problems.length).length,
    inStock: plan.filter(p => p.action === "new" && p.quantity > 0).length, noCost: plan.filter(p => p.unitCost == null).length,
    sections: [...new Set(plan.map(p => p.section ?? "Other"))].length,
  };
}
