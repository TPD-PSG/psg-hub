"use client";
// Finance › Projections (14 Dec 2026): rolling 12 months — the cash for the 52 weeks from this week, across
// the year end into the next year's main version, for one company or the whole group
// (/api/finance/projections/rolling).
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { Rolling } from "@/lib/projectionsRollingCore";
import { SERIES_COLORS, WeeklyChart } from "./ProjectionsChart";

type Data = { from: string; rolling: Rolling; years: { yearEnd: string; label: string }[]; companies: { name: string; stopsAfter: string | null; lowest: Rolling["lowest"] }[] };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const red = "#f87171";
const whole = (n: number) => fmtMoney(n, { whole: true });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

export function RollingYear({ entityId }: { entityId: number | "all" }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    void fetch(`/api/finance/projections/rolling?entityId=${entityId}`).then(async r => {
      if (!live) return;
      if (!r.ok) { setErr("Couldn't work out the next 12 months."); return; }
      setErr(""); setD(await r.json());
    }).catch(() => live && setErr("Couldn't work out the next 12 months."));
    return () => { live = false; };
  }, [entityId]);
  if (err) return <p className="text-sm text-red-400">{err}</p>;
  if (!d) return <p className="text-sm" style={muted}>Working out the next 12 months…</p>;
  const r = d.rolling;
  if (!r.weeks.length) return <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>No projection covers the weeks from w/c {fmtDate(d.from)} yet.</p>;
  const last = r.weeks.at(-1)!;
  const tile = (label: string, value: string, sub?: string, bad = false) => (
    <div className="rounded border p-2" style={card}>
      <div className="text-xs" style={muted}>{label}</div>
      <div className="text-lg font-semibold" style={{ color: bad ? red : "#fff" }}>{value}</div>
      {sub && <div className="text-xs" style={muted}>{sub}</div>}
    </div>
  );
  return (
    <div className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="text-white font-semibold">Next 12 months</div>
      <p className="text-xs" style={muted}>
        The cash for the {r.weeks.length} weeks from w/c {fmtDate(d.from)}, running across the year end into the next year&apos;s main version
        {d.years.length ? ` (${d.years.map(y => `year to ${fmtDate(y.yearEnd)}: ${y.label}`).join("; ")})` : ""}{entityId === "all" ? ", each company's added up" : ""}. The projection, not the bank: the real money so far is on each version&apos;s Actual so far.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        {tile("Cash at the start", whole(r.start), `before w/c ${fmtDate(d.from)}`, r.start < 0)}
        {tile("Lowest point", r.lowest ? whole(r.lowest.amount) : "–", r.lowest ? `w/c ${fmtDate(r.lowest.date)}` : undefined, (r.lowest?.amount ?? 0) < 0)}
        {tile(`Cash at w/c ${fmtDate(last.date)}`, whole(last.closing), undefined, last.closing < 0)}
        {tile("Weeks below £0", String(r.belowZero.weeks), r.belowZero.first ? `first w/c ${fmtDate(r.belowZero.first)}` : "none", r.belowZero.weeks > 0)}
      </div>
      {r.stopsAfter && (
        <p className="text-sm" style={{ color: "#fbbf24" }}>
          {entityId === "all"
            ? `Stops short: ${d.companies.filter(c => c.stopsAfter).map(c => `${c.name} has nothing after ${fmtDate(c.stopsAfter!)}`).join("; ")}. Import or copy the next year to see the full 12 months.`
            : `Stops at the year to ${fmtDate(r.stopsAfter)}: there's no projection for the year after. Import or copy one to see the full 12 months.`}
        </p>
      )}
      {r.jumps.map(j => (
        <p key={j.date + j.yearEnd} className="text-sm" style={{ color: "#fbbf24" }}>
          The year to {fmtDate(j.yearEnd)} starts from its own cash ({whole(j.now)}), not the year before&apos;s end ({whole(j.was)}). To join them, tick &ldquo;follows on from the year before&rdquo; on that year.
        </p>
      ))}
      <WeeklyChart label="Cash at the end of each week, the next 12 months" dates={r.weeks.map(w => w.date)}
        series={[{ name: "Cash", color: SERIES_COLORS[0], data: r.weeks.map(w => w.closing) }]} />
      <div className="overflow-x-auto">
        <table className="text-sm min-w-full">
          <thead><tr className="text-xs" style={muted}>
            <th scope="col" className="py-1 pr-3 text-left font-normal">Month</th>
            <th scope="col" className="py-1 px-2 text-right font-normal">Money in</th>
            <th scope="col" className="py-1 px-2 text-right font-normal">Money out</th>
            <th scope="col" className="py-1 px-2 text-right font-normal">Cash at the end</th>
          </tr></thead>
          <tbody>
            {r.months.map(m => (
              <tr key={m.month} className="border-t" style={border}>
                <th scope="row" className="py-1 pr-3 text-left font-normal whitespace-nowrap" style={muted}>{monthName(m.month)}</th>
                <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">{whole(m.in)}</td>
                <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">{whole(-m.out)}</td>
                <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap font-semibold" style={{ color: m.closing < 0 ? red : "#fff" }}>{whole(m.closing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs" style={muted}>A week counts in the month its Thursday is in; the first and last months can be part months.</p>
    </div>
  );
}
