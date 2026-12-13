// Finance › Projections (13 Dec 2026, Toby: "do all of them"): the Monday warning. For each company's main
// version of the year we're in: is the cash from today on (from the real bank balance where the Hub has one)
// going below the version's warning level, and is the real money so far further from the projection than
// the year's alert level? Pure (no imports) so tests can use it.

export type AlertInput = {
  company: string; label: string; versionId: number;
  warnBelow: number; drift: number; // drift 0 = off
  dates: string[]; closing: (number | null)[]; fromWeek: number; fromBank: boolean;
  actual: { weeks: number; through: string | null; projectedNet: number; actualNet: number } | null;
};
export type AlertItem = { company: string; versionId: number; kind: "low" | "drift"; text: string };

const pounds = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function alertItems(list: AlertInput[]): AlertItem[] {
  const out: AlertItem[] = [];
  for (const a of list) {
    let low: { week: number; amount: number } | null = null;
    a.closing.forEach((c, i) => { if (i >= a.fromWeek && c != null && (!low || c < low.amount)) low = { week: i, amount: c }; });
    const lw = low as { week: number; amount: number } | null;
    if (lw && lw.amount < a.warnBelow)
      out.push({ company: a.company, versionId: a.versionId, kind: "low", text: `${a.company} (${a.label}): cash goes down to ${pounds(lw.amount)} in w/c ${day(a.dates[lw.week])}, below ${pounds(a.warnBelow)}${a.fromBank ? " (from the real bank balance on)" : ""}.` });
    if (a.drift > 0 && a.actual && a.actual.weeks > 0) {
      const gap = a.actual.actualNet - a.actual.projectedNet;
      if (Math.abs(gap) >= a.drift)
        out.push({ company: a.company, versionId: a.versionId, kind: "drift", text: `${a.company} (${a.label}): the real money so far (to w/c ${a.actual.through ? day(a.actual.through) : "?"}) is ${pounds(Math.abs(gap))} ${gap < 0 ? "worse" : "better"} than projected.` });
    }
  }
  return out;
}
