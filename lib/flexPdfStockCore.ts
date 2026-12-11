// Import rental kit from Flex's Inventory Count PDF (11 Dec 2026). Flex won't give a CSV, but its
// Inventory Count report is a PDF with real text, laid out the same on every page:
//   ITEM | Rental | All Locations | Purchase Date | Purchase Cost | Replacement Cost   (column headings)
//   CABLE > POWER CABLE                                                              (bold: the folders)
//   1M True1 to 16A (1M)          18  18        13.35  18.29                        (a product)
//     Barcode: 01016  SN: X123     1   1  08/07/2025  13.35  18.29                   (one of its units)
// This file reads those lines (already split into text pieces with their x position) and plans the
// import against what the Hub has. No database here, so it can be tested on its own.
import { cleanFolder } from "./kitFolders.ts";

export type PdfPiece = { x: number; w: number; str: string; bold: boolean };
export type PdfLine = PdfPiece[];

export type FlexUnit = { barcode: string; serial: string | null; purchasedAt: string | null; purchaseCost: number | null };
export type FlexProduct = {
  key: number; // its place in the report, used to pick it
  name: string; path: string[]; category: string; folder: string | null;
  count: number; purchaseCost: number | null; replacementCost: number | null;
  units: FlexUnit[]; problems: string[];
};

const COLS = ["Rental", "All Locations", "Purchase Date", "Purchase Cost", "Replacement Cost"] as const;
type Col = (typeof COLS)[number];

/** "1,100" → 1100, "4,800.00" → 4800, "-1" → -1; anything else null. */
export const flexNum = (s: string | undefined) => {
  const t = String(s ?? "").replace(/[£,\s]/g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
/** "08/07/2025" (UK) → "2025-07-08". */
export const flexDate = (s: string | undefined) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? "").trim());
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

// Flex prints the folder names in capitals: put them back into normal case
const KEEP = new Set(["IT", "GT", "MA", "DMX", "LED", "PSU", "PSUS", "OSB", "MDF", "ERW", "CSK", "CSK'S", "P&D", "AV", "USB", "HDMI", "SDI", "PA", "FX", "UK", "RCD", "PAT", "WHAM", "TWS", "PSG", "MS", "RHS", "CHS", "LX", "PVC", "XLR", "TV", "PC"]);
const word = (w: string) => {
  if (!w) return w;
  if (KEEP.has(w.toUpperCase())) return w.toUpperCase().replace(/'S$/, "'s");
  if (/^\d+(\.\d+)?MM$/i.test(w)) return w.toLowerCase(); // 19MM → 19mm
  if (/^[A-Z]?\d/i.test(w) && /\d/.test(w)) return w.toUpperCase(); // 13A, M12, 5U
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
};
/** One folder name: "POWER CABLE" → "Power Cable", "BOLTS & WASHERS 2" → "Bolts & Washers" (Flex's copy number dropped). */
export const tidyFolderName = (s: string) =>
  s.replace(/\s+/g, " ").trim().replace(/\s+\d+$/, "").split(" ").map(p => p.split("/").map(word).join("/")).join(" ");

/** Read the report's lines into products. Lines before the first column headings (the company and
 *  totals) and page footers are left out. */
export function readFlexPdf(lines: PdfLine[]): { products: FlexProduct[] } | { error: string } {
  let cols: { col: Col; mid: number }[] | null = null;
  let textEnd = 0;
  let inBody = false;
  let path: string[] = [];
  const products: FlexProduct[] = [];
  const text = (l: PdfLine) => l.map(p => p.str).join(" ").replace(/\s+/g, " ").trim();

  for (const line of lines) {
    const pieces = line.filter(p => p.str.trim());
    if (!pieces.length) continue;
    const all = text(pieces);
    // The column headings start the body of every page
    if (pieces.some(p => p.str.trim() === "ITEM") && pieces.some(p => p.str.trim() === "Rental")) {
      if (!cols) {
        cols = COLS.map(c => { const h = pieces.find(p => p.str.trim() === c); return h ? { col: c, mid: h.x + h.w / 2 } : null; }).filter((c): c is { col: Col; mid: number } => !!c);
        const first = pieces.find(p => p.str.trim() === "Rental")!;
        textEnd = first.x - 10;
      }
      inBody = true;
      continue;
    }
    if (/^Page \d+ of \d+/.test(all)) { inBody = false; continue; }
    if (!inBody || !cols) continue;

    const left = pieces.filter(p => p.x < textEnd);
    const right = pieces.filter(p => p.x >= textEnd);
    const name = text(left);
    if (!name) continue;
    const at: Partial<Record<Col, string>> = {};
    for (const p of right) {
      const mid = p.x + p.w / 2;
      const near = cols.reduce((a, c) => (Math.abs(c.mid - mid) < Math.abs(a.mid - mid) ? c : a));
      at[near.col] = p.str.trim();
    }

    const unit = /^Barcode:\s*(\S+)(?:\s+SN:\s*(.*))?$/.exec(name);
    if (unit) {
      const p = products[products.length - 1];
      if (!p) continue;
      p.units.push({ barcode: unit[1].toUpperCase(), serial: unit[2]?.trim() || null, purchasedAt: flexDate(at["Purchase Date"]), purchaseCost: flexNum(at["Purchase Cost"]) });
      continue;
    }
    if (!right.length && left.every(p => p.bold)) { // a folder heading
      path = name.split(/\s*>\s*/).map(tidyFolderName).filter(Boolean);
      continue;
    }
    const count = flexNum(at["All Locations"]) ?? flexNum(at.Rental);
    const problems: string[] = [];
    if (count == null) problems.push("No count");
    else if (count < 0) problems.push(`Flex has a count of ${count}`);
    else if (!Number.isInteger(count)) problems.push(`Flex has a count of ${count}`);
    const category = path[0] || "Other";
    products.push({
      key: products.length, name: name.slice(0, 120), path: [...path], category: category.slice(0, 40), folder: cleanFolder(path.slice(1).join(" / ")),
      count: count ?? 0, purchaseCost: flexNum(at["Purchase Cost"]), replacementCost: flexNum(at["Replacement Cost"]), units: [], problems,
    });
  }
  if (!cols) return { error: "That isn't a Flex Inventory Count PDF: it needs the ITEM, Rental and All Locations columns" };
  // A unit's purchase cost of 0 or none falls back to the product's
  for (const p of products) for (const u of p.units) if (!u.purchaseCost) u.purchaseCost = p.purchaseCost || null;
  return { products };
}

/** Categories that are normally left out: not rental kit (TWS materials come in through Materials & kit). */
export const LEAVE_OUT = ["Scenic Workshop", "Workshop Equipment", "Office Equipment", "Storage"];
export const leftOutByDefault = (category: string) => LEAVE_OUT.some(c => c.toLowerCase() === category.toLowerCase());

export type HubProduct = { id: number; name: string; category: string | null; folder: string | null; barcodes: string[] };
export type PlanRow = FlexProduct & {
  action: "new" | "update" | "same" | "skip";
  productId: number | null; matchedOn: "barcode" | "name" | null;
  addUnits: FlexUnit[]; makeUnits: number; changes: string[];
};

const k = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** What importing would do: each Flex product new, updated (category/folder, missing units) or the
 *  same, matched to the Hub by a unit's barcode, else by name. `elsewhere` holds barcodes already on
 *  a unit somewhere else in the Hub (another company, or another product). */
export function planFlexImport(products: FlexProduct[], hub: HubProduct[], elsewhere: Map<string, string>): PlanRow[] {
  const byBarcode = new Map<string, HubProduct>(), byName = new Map<string, HubProduct>();
  for (const h of hub) { for (const b of h.barcodes) byBarcode.set(b, h); if (!byName.has(k(h.name))) byName.set(k(h.name), h); }
  const seen = new Set<string>();
  return products.map(p => {
    const problems = [...p.problems];
    const fromBarcode = p.units.map(u => byBarcode.get(u.barcode)).find(Boolean);
    const match = fromBarcode ?? byName.get(k(p.name)) ?? null;
    const addUnits: FlexUnit[] = [];
    for (const u of p.units) {
      if (seen.has(u.barcode)) { problems.push(`Barcode ${u.barcode} is on two units in the report`); continue; }
      seen.add(u.barcode);
      const owner = byBarcode.get(u.barcode);
      if (owner && owner.id === match?.id) continue; // already here
      if (owner) { problems.push(`Barcode ${u.barcode} is already on ${owner.name}`); continue; }
      const other = elsewhere.get(u.barcode);
      if (other) { problems.push(`Barcode ${u.barcode} is already used by ${other}`); continue; }
      if (!/^[A-Z0-9._\-/]{3,40}$/.test(u.barcode)) { problems.push(`"${u.barcode}" can't be a Hub barcode`); continue; }
      addUnits.push(u);
    }
    const have = match ? match.barcodes.length : 0;
    // Kit Flex counts without a barcode for each one gets its own new Hub barcode (everything is serialised)
    const makeUnits = p.count > 0 ? Math.max(0, p.count - have - addUnits.length) : 0;
    const bad = p.count < 0 || p.problems.some(x => x === "No count");
    if (bad) return { ...p, problems, action: "skip" as const, productId: match?.id ?? null, matchedOn: null, addUnits: [], makeUnits: 0, changes: [] };
    if (!match) return { ...p, problems, action: "new" as const, productId: null, matchedOn: null, addUnits, makeUnits, changes: [] };
    const changes: string[] = [];
    if (k(match.category) !== k(p.category)) changes.push(`category ${match.category || "none"} → ${p.category}`);
    if (k(match.folder) !== k(p.folder)) changes.push(`folder ${match.folder || "none"} → ${p.folder || "none"}`);
    if (addUnits.length) changes.push(`${addUnits.length} unit${addUnits.length === 1 ? "" : "s"} with Flex barcodes`);
    if (makeUnits) changes.push(`${makeUnits} new barcode${makeUnits === 1 ? "" : "s"}`);
    return { ...p, problems, action: changes.length ? "update" as const : "same" as const, productId: match.id, matchedOn: fromBarcode ? "barcode" as const : "name" as const, addUnits, makeUnits, changes };
  });
}
