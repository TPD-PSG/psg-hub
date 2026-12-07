// Stock take (8 Dec 2026): the rules, safe for the browser. A line's difference is what was counted
// less what the Hub had when it was counted; approving adds that difference to today's level, so
// anything booked out or delivered after the count still counts.
export type TakeLine = { id: number; itemId: number; name: string; code: string | null; unit: string; section: string | null; unitCost: number | null; quantity: number; expected: number | null; counted: number | null; countedBy: string | null; countedAt: string | null; note: string | null; applied: boolean };

export const diffOf = (l: { expected: number | null; counted: number | null }) => (l.counted == null || l.expected == null ? null : Math.round((l.counted - l.expected) * 1000) / 1000);
export const valueOf = (l: { expected: number | null; counted: number | null; unitCost: number | null }) => { const d = diffOf(l); return d == null || l.unitCost == null ? 0 : Math.round(d * l.unitCost * 100) / 100; };

export function takeSummary(lines: TakeLine[]) {
  const counted = lines.filter(l => l.counted != null), diffs = counted.filter(l => (diffOf(l) ?? 0) !== 0);
  const value = (ls: TakeLine[]) => Math.round(ls.reduce((s, l) => s + valueOf(l), 0) * 100) / 100;
  return {
    items: lines.length, counted: counted.length, toCount: lines.length - counted.length, differences: diffs.length,
    over: diffs.filter(l => (diffOf(l) ?? 0) > 0).length, short: diffs.filter(l => (diffOf(l) ?? 0) < 0).length,
    valueOver: value(diffs.filter(l => (diffOf(l) ?? 0) > 0)), valueShort: value(diffs.filter(l => (diffOf(l) ?? 0) < 0)), value: value(diffs),
  };
}

/** A count from a form: a number of 0 or more, or blank to clear it. */
export function readCount(v: unknown): { counted: number | null } | { error: string } {
  if (v === "" || v == null) return { counted: null };
  const n = Number(v);
  return isFinite(n) && n >= 0 && n < 1_000_000 ? { counted: Math.round(n * 1000) / 1000 } : { error: "Enter what you counted: 0 or more" };
}
