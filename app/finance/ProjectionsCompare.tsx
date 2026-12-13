"use client";
// Finance › Projections stage 7 (13 Dec 2026): Compare versions. Two versions of the same company's year
// side by side: cash at the start, money in and out, lowest point, year end and P&L profit with the
// difference; both weekly cash balances on one chart; and what changed, by section, Sage code and part.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SECTION_LABELS, type Section } from "@/lib/projectionsCore";
import { SERIES_COLORS, WeeklyChart } from "./ProjectionsChart";

type Sum = { id: number; label: string; number: number; createdAt: string; weeks: number; firstWeek: string | null; opening: number; moneyIn: number; moneyOut: number; lowest: { week: number; amount: number; date: string | null }; yearEnd: number; profit: number; afterTax: number | null; staff: number; ideas: number };
type Row = { key: string; section: Section; nominalCode: string; codeName: string | null; part: string | null; names: string[]; a: number; b: number; diff: number };
type Cmp = { a: Sum; b: Sum; dates: string[]; closingA: (number | null)[]; closingB: (number | null)[]; biggestGap: { date: string; a: number; b: number; diff: number } | null; rows: Row[]; showParts: boolean };
type V = { id: number; label: string; createdAt: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const [COL_A, COL_B] = SERIES_COLORS;
const whole = (n: number) => fmtMoney(n, { whole: true });
const signed = (n: number) => (Math.round(n) === 0 ? "–" : `${n > 0 ? "+" : "−"}${fmtMoney(Math.abs(n), { whole: true })}`);
const short = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
// money out going up is worse; for everything else, up is better
const better = (n: number, outGood = false) => (Math.round(n) === 0 ? undefined : (n > 0) !== outGood ? "#4ade80" : "#f87171");

export function CompareVersions({ versions, onClose }: { versions: V[]; onClose: () => void }) {
  // versions come newest first: compare the one before with the newest
  const [a, setA] = useState(versions[1]?.id ?? 0);
  const [b, setB] = useState(versions[0]?.id ?? 0);
  const [c, setC] = useState<Cmp | null>(null);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    if (!a || !b || a === b) return;
    void fetch(`/api/finance/projections/compare?a=${a}&b=${b}`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!live) return;
      if (!r.ok) { setErr(d.error ?? "Couldn't compare those versions."); setC(null); return; }
      setErr(""); setC(d);
    }).catch(() => live && setErr("Couldn't compare those versions."));
    return () => { live = false; };
  }, [a, b]);

  const pick = (val: number, set: (n: number) => void, label: string) => (
    <label className="flex flex-col gap-1 text-xs" style={muted}>{label}
      <select className={inp} style={inpStyle} value={val} onChange={e => set(Number(e.target.value))}>
        {versions.map(v => <option key={v.id} value={v.id}>{v.label} · {fmtDate(v.createdAt)}</option>)}
      </select>
    </label>
  );
  const rows = c ? (all ? c.rows : c.rows.filter(r => r.diff !== 0)) : [];
  const sections = [...new Set(rows.map(r => r.section))];
  const changed = c ? c.rows.filter(r => r.diff !== 0).length : 0;
  const stat = (label: string, av: number, bv: number, opts: { outGood?: boolean; sub?: [string, string] } = {}) => (
    <tr className="border-t" style={border}>
      <th scope="row" className="px-3 py-1.5 text-left font-normal" style={muted}>{label}</th>
      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap text-white">{whole(av)}{opts.sub && <div className="text-xs" style={muted}>{opts.sub[0]}</div>}</td>
      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap text-white">{whole(bv)}{opts.sub && <div className="text-xs" style={muted}>{opts.sub[1]}</div>}</td>
      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap" style={{ color: better(bv - av, opts.outGood) }}>{signed(bv - av)}</td>
    </tr>
  );

  return (
    <div className="rounded-lg border p-4 space-y-4" style={card}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="text-white font-semibold text-sm mr-2 self-center">Compare versions</div>
        {pick(a, setA, "This version")}
        <span className="text-xs pb-2" style={muted}>with</span>
        {pick(b, setB, "this one")}
        <button type="button" onClick={() => { setA(b); setB(a); }} className="text-xs underline pb-2" style={muted}>Swap</button>
        {a !== b && a > 0 && b > 0 && <span className="text-xs pb-2 ml-auto" style={muted}>Download {versions.find(x => x.id === b)?.label} with this comparison:{" "}
          <a className="underline" href={`/api/finance/projections/versions/${b}/export?compare=${a}`}>Excel</a> ·{" "}
          <a className="underline" href={`/api/finance/projections/versions/${b}/pdf?compare=${a}`} target="_blank" rel="noopener">PDF</a></span>}
        <button type="button" onClick={onClose} className={`text-xs underline pb-2 ${a !== b ? "" : "ml-auto"}`} style={muted}>Close</button>
      </div>
      {a === b && <p className="text-sm" style={muted}>Choose two different versions.</p>}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      {c && a !== b && <>
        <div className="grid lg:grid-cols-[minmax(0,22rem)_1fr] gap-4">
          <table className="w-full text-sm self-start">
            <caption className="sr-only">Summary of the two versions</caption>
            <thead><tr className="text-xs" style={muted}>
              <th scope="col" className="px-3 py-1.5" />
              <th scope="col" className="px-3 py-1.5 text-right font-medium"><span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-0.5 rounded" style={{ backgroundColor: COL_A }} />{c.a.label}</span></th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium"><span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-0.5 rounded" style={{ backgroundColor: COL_B }} />{c.b.label}</span></th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">Difference</th>
            </tr></thead>
            <tbody>
              {stat("Cash at the start", c.a.opening, c.b.opening)}
              {stat("Money in", c.a.moneyIn, c.b.moneyIn)}
              {stat("Money out", c.a.moneyOut, c.b.moneyOut, { outGood: true })}
              {stat("Lowest point", c.a.lowest.amount, c.b.lowest.amount, { sub: [`w/c ${short(c.a.lowest.date)}`, `w/c ${short(c.b.lowest.date)}`] })}
              {stat("Cash at the end", c.a.yearEnd, c.b.yearEnd)}
              {stat("P&L profit for the year", c.a.profit, c.b.profit)}
              {c.a.afterTax != null && c.b.afterTax != null && stat("Profit after tax", c.a.afterTax, c.b.afterTax)}
            </tbody>
          </table>
          <div className="space-y-2 min-w-0">
            <WeeklyChart dates={c.dates} series={[{ name: c.a.label, color: COL_A, data: c.closingA }, { name: c.b.label, color: COL_B, data: c.closingB }]}
              label={`Cash at the end of each week: lowest ${whole(c.a.lowest.amount)} in ${c.a.label}, ${whole(c.b.lowest.amount)} in ${c.b.label}`} />
            <p className="text-xs" style={muted}>
              {c.biggestGap ? <>The cash differs most in w/c {fmtDate(c.biggestGap.date)}: {whole(c.biggestGap.a)} in {c.a.label}, {whole(c.biggestGap.b)} in {c.b.label} ({signed(c.biggestGap.diff)}).</> : "The weekly cash is the same in both."}
              {c.a.weeks !== c.b.weeks || c.a.firstWeek !== c.b.firstWeek ? ` ${c.a.label} has ${c.a.weeks} weeks from ${short(c.a.firstWeek)}; ${c.b.label} has ${c.b.weeks} from ${short(c.b.firstWeek)}.` : ""}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="text-left pb-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide" style={muted}>What changed</span>
                <span className="text-xs" style={muted}>{changed ? `${changed} Sage code${changed === 1 ? "" : "s"}${c.showParts ? " and parts" : ""} differ (year totals, with VAT as paid)` : "No differences in the lines"}</span>
                <label className="text-xs inline-flex items-center gap-1.5" style={muted}><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Show unchanged too</label>
              </div>
            </caption>
            <thead><tr className="text-xs text-left" style={muted}>
              <th scope="col" className="px-3 py-1.5 font-medium">Sage code{c.showParts ? ", part" : ""} and lines</th>
              <th scope="col" className="px-3 py-1.5 font-medium text-right">{c.a.label}</th>
              <th scope="col" className="px-3 py-1.5 font-medium text-right">{c.b.label}</th>
              <th scope="col" className="px-3 py-1.5 font-medium text-right">Difference</th>
            </tr></thead>
            {sections.map(sec => {
              const out = sec !== "income" && sec !== "other_in";
              return (
                <tbody key={sec}>
                  <tr><th colSpan={4} scope="colgroup" className="px-3 pt-3 pb-1 text-left text-xs font-semibold text-white">{SECTION_LABELS[sec]}</th></tr>
                  {rows.filter(r => r.section === sec).map(r => (
                    <tr key={r.key} className="border-t" style={border}>
                      <td className="px-3 py-1.5">
                        <div><span className="text-white">{r.nominalCode}</span> <span className="text-xs" style={muted}>{r.codeName ?? ""}{c.showParts && r.part ? ` · ${r.part}` : ""}</span></div>
                        <div className="text-xs" style={muted}>{r.names.join(", ")}</div>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{r.a ? whole(r.a) : "–"}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{r.b ? whole(r.b) : "–"}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap" style={{ color: better(r.diff, out) }}>{signed(r.diff)}</td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      </>}
    </div>
  );
}
