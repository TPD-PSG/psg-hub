"use client";
// Finance › Projections (13 Dec 2026): the "What if" tab: sliders for sales, costs and paying late, with the
// cash now and with the change side by side (nothing is saved).
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SERIES_COLORS, WeeklyChart } from "./ProjectionsChart";

type Knobs = { sales: number; costs: number; overheads: number; inLate: number; outLate: number };
type Sum = { yearEnd: number; lowest: { amount: number; date: string | null }; moneyIn: number; moneyOut: number; profit: number; afterTax: number | null; closing: number[] };
type Answer = { from: number; fromDate: string | null; dates: string[]; before: Sum; after: Sum; past: { in: number; out: number } };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const red = "#f87171";
const whole = (n: number) => fmtMoney(n, { whole: true });
/** the lowest cash at the end of a week, from week `from` on */
const low = (closing: number[], from: number) => closing.reduce((m, c, i) => (i >= from && c < m.amount ? { week: i, amount: c } : m), { week: -1, amount: Infinity });
const START: Knobs = { sales: 0, costs: 0, overheads: 0, inLate: 0, outLate: 0 };
const SLIDERS: { key: keyof Knobs; label: string; min: number; max: number; step: number; unit: "%" | "weeks" }[] = [
  { key: "sales", label: "Sales (Income)", min: -50, max: 50, step: 1, unit: "%" },
  { key: "costs", label: "Cost of sales", min: -50, max: 50, step: 1, unit: "%" },
  { key: "overheads", label: "Running costs (including wages)", min: -50, max: 50, step: 1, unit: "%" },
  { key: "inLate", label: "Customers pay later by", min: 0, max: 12, step: 1, unit: "weeks" },
  { key: "outLate", label: "We pay suppliers later by", min: 0, max: 12, step: 1, unit: "weeks" },
];

export function WhatIf({ id, warnBelow }: { id: number; warnBelow?: number }) {
  const [k, setK] = useState<Knobs>(START);
  const [a, setA] = useState<Answer | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      const q = new URLSearchParams(Object.entries(k).map(([x, y]) => [x, String(y)]));
      void fetch(`/api/finance/projections/versions/${id}/what-if?${q}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) { if (d) { setA(d); setErr(""); } else setErr("Couldn't work it out."); } }).catch(() => live && setErr("Couldn't work it out."));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [id, k]);
  // money out: shown as a positive figure, and less is better
  const row = (name: string, b: number | null, c: number | null, out = false) => {
    const d = b != null && c != null ? (out ? b - c : c - b) : null;
    return (
      <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
        <th scope="row" className="py-1 pr-3 text-left font-normal" style={muted}>{name}</th>
        <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap" style={{ color: !out && (b ?? 0) < 0 ? red : undefined }}>{b == null ? "–" : whole(b)}</td>
        <td className="py-1 px-2 text-right tabular-nums text-white whitespace-nowrap" style={{ color: !out && (c ?? 0) < 0 ? red : undefined }}>{c == null ? "–" : whole(c)}</td>
        <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap" style={{ color: d == null || Math.abs(d) < 0.5 ? "var(--psg-muted)" : d > 0 ? "#4ade80" : red }}>{d == null ? "" : Math.abs(d) < 0.5 ? "£0" : `${d > 0 ? "better by " : "worse by "}${whole(Math.abs(d))}`}</td>
      </tr>
    );
  };
  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4 space-y-3" style={card}>
        <div className="flex items-center justify-between gap-3">
          <div className="text-white font-semibold text-sm">What if</div>
          <button type="button" className="text-xs underline" style={muted} onClick={() => setK(START)}>Back to as it is</button>
        </div>
        <p className="text-xs" style={muted}>
          Try changes from {a?.fromDate ? `w/c ${fmtDate(a.fromDate)}` : "this week"} on, without saving anything. Costs worked out as a percentage of income move with it.
          To keep a change, make it on the lines and save a new version.
        </p>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
          {SLIDERS.map(s => (
            <label key={s.key} className="flex flex-col gap-1 text-xs" style={muted}>
              <span>{s.label}: <b className="text-white">{s.unit === "%" ? `${k[s.key] > 0 ? "+" : ""}${k[s.key]}%` : `${k[s.key]} week${k[s.key] === 1 ? "" : "s"}`}</b></span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={k[s.key]} onChange={e => setK(x => ({ ...x, [s.key]: Number(e.target.value) }))}
                aria-valuetext={s.unit === "%" ? `${k[s.key]}%` : `${k[s.key]} weeks`} />
            </label>
          ))}
        </div>
      </div>
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      {a && <>
        <div className="rounded-lg border p-4 space-y-2" style={card}>
          <table className="text-sm"><thead><tr className="text-xs" style={muted}><th /><th scope="col" className="px-2 text-right font-medium">As it is</th><th scope="col" className="px-2 text-right font-medium">What if</th><th scope="col" className="px-2 text-right font-medium">Difference</th></tr></thead>
            <tbody>
              {row("Money in", a.before.moneyIn, a.after.moneyIn)}
              {row("Money out", a.before.moneyOut, a.after.moneyOut, true)}
              {row("Cash at the end", a.before.yearEnd, a.after.yearEnd)}
              {row("Lowest point from now on", low(a.before.closing, a.from).amount, low(a.after.closing, a.from).amount)}
              {row("Profit before tax", a.before.profit, a.after.profit)}
              {row("Profit after tax", a.before.afterTax, a.after.afterTax)}
            </tbody>
          </table>
          {a.dates[low(a.after.closing, a.from).week] && <p className="text-xs" style={muted}>With the change, the lowest point from now on is in w/c {fmtDate(a.dates[low(a.after.closing, a.from).week])}.</p>}
          {(a.past.in > 0 || a.past.out > 0) && <p className="text-xs" style={muted}>Pushed past the year end: {whole(a.past.in)} in{a.past.out ? ` and ${whole(a.past.out)} out` : ""} (in next year instead).</p>}
        </div>
        <div className="rounded-lg border p-4" style={card}>
          <WeeklyChart label="Cash at the end of each week: as it is and what if" dates={a.dates}
            series={[{ name: "As it is", color: SERIES_COLORS[0], data: a.before.closing }, { name: "What if", color: SERIES_COLORS[1], data: a.after.closing }]}
            level={warnBelow != null ? { value: warnBelow, name: `Warn below ${whole(warnBelow)}` } : undefined} />
        </div>
      </>}
    </div>
  );
}
