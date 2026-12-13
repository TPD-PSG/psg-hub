// Finance › Projections quarterly reviews (13 Dec 2026, Toby: review pack + sign-off): the quarters of a
// company's year, and the quarter's figures from two "so far" readings (to the quarter's start and to its
// end). Pure: tests import it directly.

const DAY = 864e5;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const p2 = (n: number) => Math.round(n * 100) / 100;

/** The four quarters of the year ending yearEnd (a month end): 1 to 4, each with its first and last day. */
export function quartersOf(yearEnd: string) {
  const ye = utc(yearEnd);
  const startMonth = new Date(Date.UTC(ye.getUTCFullYear(), ye.getUTCMonth() - 11, 1));
  return [1, 2, 3, 4].map(q => {
    const start = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + (q - 1) * 3, 1));
    const end = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + q * 3, 0));
    return { quarter: q, start: iso(start), end: q === 4 ? yearEnd : iso(end) };
  });
}
export const dayAfter = (d: string) => iso(new Date(utc(d).getTime() + DAY));

type Totals = { projIn: number; projOut: number; actIn: number; actOut: number };
type Row = { dir: "in" | "out"; code: string | null; name?: string | null; projected: number; actual: number };

/** The quarter alone: the reading to its end less the reading to its start (rows matched by direction and code). */
export function quarterOnly(toEnd: { totals: Totals; rows: Row[] }, toStart: { totals: Totals; rows: Row[] }) {
  const t = (k: keyof Totals) => p2(toEnd.totals[k] - toStart.totals[k]);
  const totals = { projIn: t("projIn"), projOut: t("projOut"), actIn: t("actIn"), actOut: t("actOut") };
  const before = new Map(toStart.rows.map(r => [`${r.dir}|${r.code ?? ""}`, r]));
  const rows = toEnd.rows.map(r => {
    const b = before.get(`${r.dir}|${r.code ?? ""}`);
    const projected = p2(r.projected - (b?.projected ?? 0)), actual = p2(r.actual - (b?.actual ?? 0));
    return { dir: r.dir, code: r.code, name: r.name ?? null, projected, actual, diff: p2(actual - projected) };
  }).filter(r => r.projected || r.actual)
    .sort((a, b) => (a.dir === b.dir ? Math.abs(b.diff) - Math.abs(a.diff) : a.dir === "in" ? -1 : 1));
  return { totals, rows };
}

/** Quarters that ended in the last `days` days (and so want a review), oldest first. */
export function endedRecently(yearEnd: string, today: string, days = 45) {
  return quartersOf(yearEnd).filter(q => q.end < today && utc(today).getTime() - utc(q.end).getTime() <= days * DAY);
}

/** Wrap text into lines of at most `n` characters, at spaces (for the PDF). */
export function wrap(text: string, n = 150) {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      if ((line + " " + w).trim().length > n) { if (line) out.push(line); line = w; } else line = (line + " " + w).trim();
    }
    out.push(line);
  }
  return out;
}

/** The cash at the end of the last week that starts on or before `day` (the opening cash when none does). */
export function cashAt(dates: string[], closing: number[], opening: number, day: string): number {
  let at = opening;
  dates.forEach((d, i) => { if (d <= day) at = closing[i] ?? at; });
  return at;
}

/** The lowest end-of-week cash in weeks starting after `day` (null when there are none). */
export function lowestAfter(dates: string[], closing: number[], day: string): { date: string; amount: number } | null {
  let low: { date: string; amount: number } | null = null;
  dates.forEach((d, i) => { if (d > day && (low == null || closing[i] < low.amount)) low = { date: d, amount: closing[i] }; });
  return low;
}
