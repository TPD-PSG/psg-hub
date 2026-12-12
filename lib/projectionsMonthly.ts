// Finance › Projections (13 Dec 2026, extras): weekly cash added up by month (week → month by its Thursday,
// as the P&L does; weeks after the year end are left out), for the PDF.
import { monthOfWeek, weeksInYear } from "./projectionsPL.ts";

const p2 = (n: number) => Math.round(n * 100) / 100;

export function monthlyCash(g: { dates: string[]; sections: { section: string; amounts: number[] }[]; moneyIn: number[]; moneyOut: number[]; opening: number[]; closing: number[] }, yearEnd: string) {
  const weeks = weeksInYear(g.dates, yearEnd);
  const monthOf = new Map(weeks.map(i => [i, monthOfWeek(g.dates[i], yearEnd)]));
  const add = (a: number[]) => { const m = Array(12).fill(0); for (const i of weeks) m[monthOf.get(i)!] += a[i] ?? 0; return m.map(p2); };
  const firstLast = (pick: "first" | "last", a: number[]) => {
    const m: (number | null)[] = Array(12).fill(null);
    for (const i of weeks) { const k = monthOf.get(i)!; if (pick === "last" || m[k] == null) m[k] = a[i]; }
    return m;
  };
  const moneyIn = add(g.moneyIn), moneyOut = add(g.moneyOut);
  return {
    sections: g.sections.map(s => ({ section: s.section, months: add(s.amounts) })),
    moneyIn, moneyOut, net: moneyIn.map((x, i) => p2(x - moneyOut[i])),
    opening: firstLast("first", g.opening), closing: firstLast("last", g.closing),
    left: g.dates.length - weeks.length,
  };
}
