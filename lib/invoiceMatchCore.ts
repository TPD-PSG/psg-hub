// Invoice-to-budget matching (Dec 2026): the rules, browser-safe and with no imports beyond the
// budget alert rule, so the tests and the page agree with the server.
//   Claude reads the invoice and suggests where it belongs, from the show's real budget lines only.
//   These rules check those picks, put an exact PO number match first, spot an invoice that's
//   already in the Hub, and say when filing it would push a spend item or line over its estimate.
import { alertLevel } from "./budgetAlertsCore.ts";

export type InvoiceFacts = {
  supplier: string | null;
  invoiceNumber: string | null;
  poNumber: string | null;
  issueDate: string | null; // YYYY-MM-DD
  dueDate: string | null;
  net: number | null; // ex VAT
  vat: number | null;
  gross: number | null; // inc VAT
  summary: string | null; // what it's for, in a few words
  showName: string | null; // a show, production or venue the invoice names
};

export type SpendOption = {
  expenseId: number;
  description: string;
  supplier: string | null;
  poNumber: string | null;
  estimated: number; // PM budget
  committed: number; // Net Cost
  spent: number; // Gross Cost
  invoiceNumbers: string[];
  invoicedNet: number; // the nets of its invoices so far
};

export type LineOption = {
  lineId: number;
  productionId: number;
  productionName: string;
  department: string;
  description: string;
  nominalCode: string | null;
  allocation: number;
  net: number; // the line's Net Cost now (spend items + linked haulage)
  items: SpendOption[];
};

export type AiPick = { lineId: number; expenseId: number | null; confidence: "high" | "medium" | "low"; reason: string };

export type Suggestion = {
  lineId: number;
  expenseId: number | null; // null = a new spend item on the line
  productionId: number;
  productionName: string;
  lineLabel: string;
  expenseLabel: string | null;
  confidence: "high" | "medium" | "low";
  reasons: string[];
  flags: string[];
};

export type Duplicate = { productionName: string; lineLabel: string; expenseLabel: string; invoiceNumber: string };

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A reference with spacing, punctuation and a leading "PO" ignored: "PO 2026/004" = "2026004". */
export function refKey(s: string | null | undefined): string {
  return (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^PO(?=\d)/, "").replace(/^0+(?=\d)/, "");
}
export const sameRef = (a: string | null | undefined, b: string | null | undefined) => {
  const x = refKey(a), y = refKey(b);
  return x.length >= 3 && x === y;
};

const COMPANY_WORDS = /\b(ltd|limited|plc|llp|llc|inc|co|company|uk|group|the|and|t\/a)\b/g;
export function supplierKey(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/&/g, " and ").replace(/[.,'’()]/g, " ").replace(COMPANY_WORDS, " ").replace(/[^a-z0-9]+/g, "");
}
/** Same supplier: equal once "Ltd", "The" and punctuation are dropped, or one name inside the other. */
export function sameSupplier(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = supplierKey(a), y = supplierKey(b);
  if (x.length < 3 || y.length < 3) return false;
  if (x === y) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 5 && long.includes(short);
}

export const lineLabel = (l: LineOption) => `${l.department}: ${l.description}`;

/** The net this invoice adds: its net, else its gross (when it shows no VAT split). */
export const invoiceNet = (f: Pick<InvoiceFacts, "net" | "gross" | "vat">) =>
  f.net ?? (f.gross != null && f.vat != null ? f.gross - f.vat : f.gross) ?? 0;

/** An invoice with the same number already filed against a spend item (same supplier where both are known). */
export function findDuplicate(facts: InvoiceFacts, lines: LineOption[]): Duplicate | null {
  if (!facts.invoiceNumber || refKey(facts.invoiceNumber).length < 3) return null;
  for (const l of lines) for (const x of l.items) {
    const hit = x.invoiceNumbers.find(n => sameRef(n, facts.invoiceNumber));
    if (!hit) continue;
    if (facts.supplier && x.supplier && !sameSupplier(facts.supplier, x.supplier)) continue;
    return { productionName: l.productionName, lineLabel: lineLabel(l), expenseLabel: x.description, invoiceNumber: hit };
  }
  return null;
}

/** Net Cost of a spend item once this invoice is on it: never below what's been invoiced. */
export function committedAfter(item: Pick<SpendOption, "committed" | "invoicedNet"> | null, addNet: number): number {
  if (!item) return addNet;
  return Math.max(item.committed, item.invoicedNet + addNet);
}

/** What filing the invoice here would push over: the spend item's PM budget, and the line's allocation. */
export function overFlags(line: LineOption, item: SpendOption | null, addNet: number): string[] {
  const out: string[] = [];
  const after = committedAfter(item, addNet);
  if (item && item.estimated > 0 && after > item.estimated + 0.005 && item.committed <= item.estimated + 0.005) {
    out.push(`Takes "${item.description}" to ${gbp(after)} net, ${gbp(after - item.estimated)} over its PM budget of ${gbp(item.estimated)}`);
  }
  const lineAfter = line.net - (item?.committed ?? 0) + after;
  const before = alertLevel(line.allocation, line.net), now = alertLevel(line.allocation, lineAfter);
  if (now === 100 && before < 100) out.push(`Takes ${lineLabel(line)} over budget: ${gbp(lineAfter)} net against ${gbp(line.allocation)}`);
  else if (now === 100 && lineAfter > line.net + 0.005) out.push(`${lineLabel(line)} is already over budget; this adds ${gbp(lineAfter - line.net)}`);
  else if (now === 90 && before < 90) out.push(`Takes ${lineLabel(line)} to ${Math.round((lineAfter / line.allocation) * 100)}% of its budget`);
  return out;
}

const RANK = { high: 0, medium: 1, low: 2 } as const;

/**
 * The suggestions to show, best first, at most three:
 *   1. spend items whose PO number matches the invoice's (high: a PO is proof)
 *   2. Claude's picks, checked against the real lines (an id that isn't there is dropped)
 *   3. with nothing else, spend items from the same supplier (medium)
 */
export function rankMatches(facts: InvoiceFacts, lines: LineOption[], picks: AiPick[], max = 3): Suggestion[] {
  const lineById = new Map(lines.map(l => [l.lineId, l]));
  const out: Suggestion[] = [];
  const addNet = invoiceNet(facts);
  const add = (line: LineOption, item: SpendOption | null, confidence: Suggestion["confidence"], reason: string) => {
    const same = out.find(s => s.lineId === line.lineId && s.expenseId === (item?.expenseId ?? null));
    if (same) {
      if (reason && !same.reasons.includes(reason)) same.reasons.push(reason);
      if (RANK[confidence] < RANK[same.confidence]) same.confidence = confidence;
      return;
    }
    out.push({
      lineId: line.lineId, expenseId: item?.expenseId ?? null,
      productionId: line.productionId, productionName: line.productionName,
      lineLabel: lineLabel(line), expenseLabel: item?.description ?? null,
      confidence, reasons: reason ? [reason] : [], flags: overFlags(line, item, addNet),
    });
  };

  if (facts.poNumber) {
    for (const l of lines) for (const x of l.items) {
      if (sameRef(x.poNumber, facts.poNumber)) add(l, x, "high", `PO number ${x.poNumber} matches the invoice`);
    }
  }
  for (const p of picks) {
    const line = lineById.get(p.lineId);
    if (!line) continue; // not one of the lines we offered: never shown
    const item = p.expenseId == null ? null : line.items.find(x => x.expenseId === p.expenseId);
    if (p.expenseId != null && !item) { add(line, null, "low", p.reason); continue; } // the line's right, the item isn't on it
    add(line, item ?? null, p.confidence, (p.reason ?? "").trim());
  }
  if (!out.length && facts.supplier) {
    for (const l of lines) for (const x of l.items) {
      if (sameSupplier(x.supplier, facts.supplier)) add(l, x, "medium", `Same supplier: ${x.supplier}`);
    }
  }
  // PO matches stay first; the rest keep Claude's order within each confidence
  const po = out.filter(s => s.reasons.some(r => r.startsWith("PO number")));
  const rest = out.filter(s => !po.includes(s)).sort((a, b) => RANK[a.confidence] - RANK[b.confidence]);
  return [...po, ...rest].slice(0, max);
}

/** Which suggestion the person went with: 0 = the top one, 1–2 = another, -1 = their own choice. */
export function choiceRank(suggestions: Pick<Suggestion, "lineId" | "expenseId">[], lineId: number, expenseId: number | null): number {
  return suggestions.findIndex(s => s.lineId === lineId && (s.expenseId ?? null) === (expenseId ?? null));
}

/** The phase a new spend item belongs in, from the invoice date against the show's dates. */
export function phaseFor(invoiceDate: string | null, start: string | null, end: string | null): string {
  if (!invoiceDate) return "Capitalisation";
  if (end && invoiceDate > end.slice(0, 10)) return "closing";
  if (start && invoiceDate >= start.slice(0, 10)) return "running";
  return "Capitalisation";
}

/** The budget as Claude sees it: one line per budget line and spend item, with the ids it must pick from. */
export function candidateText(lines: LineOption[]): string {
  const rows: string[] = [];
  let show = "";
  for (const l of lines) {
    if (l.productionName !== show) { show = l.productionName; rows.push(`\n## ${show}`); }
    rows.push(`LINE ${l.lineId} | ${lineLabel(l)}${l.nominalCode ? ` | nominal ${l.nominalCode}` : ""} | budget ${gbp(l.allocation)}, net so far ${gbp(l.net)}`);
    for (const x of l.items) {
      const bits = [`  ITEM ${x.expenseId} | ${x.description}`];
      if (x.supplier) bits.push(`supplier ${x.supplier}`);
      if (x.poNumber) bits.push(`PO ${x.poNumber}`);
      bits.push(`PM budget ${gbp(x.estimated)}, net ${gbp(x.committed)}`);
      if (x.invoiceNumbers.length) bits.push(`invoices ${x.invoiceNumbers.join(", ")}`);
      rows.push(bits.join(" | "));
    }
  }
  return rows.join("\n").trim();
}

/** How often the top suggestion had the right budget line (the roadmap's "9 of 10"), over matches that had one. */
export function hitRate(log: { topLineId: number | null; chosenLineId: number }[]): { right: number; of: number } {
  const scored = log.filter(l => l.topLineId != null);
  return { right: scored.filter(l => l.topLineId === l.chosenLineId).length, of: scored.length };
}
