"use client";
// Finance › Projections (13 Dec 2026): several years at a glance for one company: each year's main version
// side by side, oldest first (from /api/finance/projections/years).
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";

type Year = {
  projectionId: number; yearEnd: string; versionId: number; label: string; marked: boolean; signed: boolean; real: string | null; followsOn: boolean;
  cashStart: number; moneyIn: number; moneyOut: number; cashEnd: number; lowest: { amount: number; date: string | null };
  sales: number; gross: number; profit: number; tax: number; afterTax: number; lossOut: number;
  assets: number; liabilities: number; net: number; balances: boolean;
};
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const red = "#f87171";
const whole = (n: number) => fmtMoney(n, { whole: true });

export function YearsAtAGlance({ entityId, onOpen }: { entityId: number; onOpen: (versionId: number) => void }) {
  const [years, setYears] = useState<Year[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    void fetch(`/api/finance/projections/years?entityId=${entityId}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) { if (d) setYears(d.years); else setErr("Couldn't load the years."); } }).catch(() => live && setErr("Couldn't load the years."));
    return () => { live = false; };
  }, [entityId]);
  if (err) return <p className="text-sm text-red-400" role="alert">{err}</p>;
  if (!years) return <p className="text-sm" style={muted}>Loading…</p>;
  if (!years.length) return <p className="text-sm" style={muted}>No years yet.</p>;
  const row = (name: string, get: (y: Year) => number, opts: { strong?: boolean; sub?: (y: Year) => string | null } = {}) => (
    <tr className="border-t" style={border}>
      <th scope="row" className={`py-1.5 pr-4 text-left whitespace-nowrap ${opts.strong ? "font-semibold text-white" : "font-normal"}`} style={opts.strong ? undefined : muted}>{name}</th>
      {years.map(y => {
        const n = get(y);
        return <td key={y.projectionId} className={`py-1.5 px-3 text-right tabular-nums whitespace-nowrap ${opts.strong ? "font-semibold" : ""}`} style={{ color: n < 0 ? red : opts.strong ? "#fff" : undefined }}>
          {whole(n)}{opts.sub?.(y) && <div className="text-xs font-normal" style={muted}>{opts.sub(y)}</div>}
        </td>;
      })}
    </tr>
  );
  const heading = (t: string) => <tr><th colSpan={years.length + 1} scope="colgroup" className="pt-3 pb-1 text-left text-xs font-semibold uppercase tracking-wide" style={muted}>{t}</th></tr>;
  return (
    <div className="rounded-lg border p-4 space-y-2" style={card}>
      <div className="text-white font-semibold text-sm">Years at a glance</div>
      <p className="text-xs" style={muted}>Each year&apos;s main version. Click a year to open it.</p>
      <div className="overflow-x-auto"><table className="text-sm">
        <thead><tr>
          <th scope="col" className="sr-only">Figure</th>
          {years.map(y => (
            <th key={y.projectionId} scope="col" className="px-3 pb-1 text-right font-medium align-bottom">
              <button type="button" className="text-white underline" onClick={() => onOpen(y.versionId)}>Year to {fmtDate(y.yearEnd)}</button>
              <div className="text-xs font-normal" style={muted}>{y.label}{y.signed ? " · signed off" : ""}{y.followsOn ? " · follows on" : ""}{y.real ? ` · real to ${fmtDate(y.real)}` : ""}</div>
            </th>
          ))}
        </tr></thead>
        <tbody>
          {heading("Cash")}
          {row("Cash at the start", y => y.cashStart)}
          {row("Money in", y => y.moneyIn)}
          {row("Money out", y => y.moneyOut)}
          {row("Cash at the end", y => y.cashEnd, { strong: true })}
          {row("Lowest point", y => y.lowest.amount, { sub: y => (y.lowest.date ? `w/c ${fmtDate(y.lowest.date)}` : null) })}
          {heading("Profit and loss")}
          {row("Sales", y => y.sales)}
          {row("Gross profit", y => y.gross)}
          {row("Profit before tax", y => y.profit)}
          {row("Corporation tax", y => y.tax)}
          {row("Profit after tax", y => y.afterTax, { strong: true })}
          {years.some(y => y.lossOut) && row("Losses carried on", y => y.lossOut)}
          {heading("Balance sheet at the year end")}
          {row("What we own", y => y.assets)}
          {row("What we owe", y => y.liabilities)}
          {row("Net worth", y => y.net, { strong: true, sub: y => (y.balances ? null : "doesn't balance") })}
        </tbody>
      </table></div>
    </div>
  );
}
