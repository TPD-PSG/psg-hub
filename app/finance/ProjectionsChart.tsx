"use client";
// Finance › Projections (13 Dec 2026): a weekly cash line chart, shared by Purchase tests (stage 6) and
// Compare versions (stage 7). One £ axis, a legend, a dot at each line's lowest point, an optional dashed
// level, and a crosshair + tooltip on hover. A week a series has no figure for is left as a gap.
import { useRef, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";

export type Series = { name: string; color: string; data: (number | null)[] };
// series colours, checked for the dark card (lightness, chroma, colour-blind separation, contrast)
export const SERIES_COLORS = ["#338ced", "#e76624"] as const;

export function WeeklyChart({ dates, series, level, label }: { dates: string[]; series: Series[]; level?: { value: number; name: string }; label: string }) {
  const W = 800, H = 260, L = 64, R = 16, T = 12, B = 28;
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const n = dates.length;
  const nums = series.flatMap(s => s.data.filter((v): v is number => v != null));
  const all = [...nums, ...(level ? [level.value] : []), 0];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi === lo) { hi += 1000; lo -= 1000; }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const step = (() => { const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw; })();
  const ticks: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const x = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (d: (number | null)[]) => { let p = "", pen = false; d.forEach((v, i) => { if (v == null) { pen = false; return; } p += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }); return p; };
  const month = (d: string) => new Date(`${d}T00:00:00Z`).getUTCMonth();
  // a label for each month's first week, leaving out one that would sit on top of the next
  const months = dates.map((d, i) => ({ d, i })).filter(({ d, i }) => i === 0 || month(d) !== month(dates[i - 1]))
    .filter((m, k, list) => k === list.length - 1 || x(list[k + 1].i) - x(m.i) >= 34);
  const fmtK = (v: number) => (Math.abs(v) >= 1000 ? `£${Math.round(v / 1000).toLocaleString("en-GB")}k` : `£${Math.round(v)}`);
  const lowOf = (d: (number | null)[]) => { let b = -1; d.forEach((v, i) => { if (v != null && (b < 0 || v < (d[b] as number))) b = i; }); return b; };
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || n < 1) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))));
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-4 text-xs" aria-hidden="true">
        {series.map(s => <span key={s.name} className="inline-flex items-center gap-1.5"><span className="inline-block w-4 h-0.5 rounded" style={{ backgroundColor: s.color }} />{s.name}</span>)}
        {level && <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dashed" style={{ borderColor: "var(--psg-muted)" }} />{level.name}</span>}
      </div>
      <div className="relative">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={label} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {ticks.map(v => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--psg-card-border)" strokeWidth={v === 0 ? 1.5 : 1} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--psg-muted)">{fmtK(v)}</text>
            </g>
          ))}
          {months.map(({ d, i }) => <text key={d} x={x(i)} y={H - 8} fontSize="11" fill="var(--psg-muted)" textAnchor={i === 0 ? "start" : "middle"}>{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</text>)}
          {level && <line x1={L} x2={W - R} y1={y(level.value)} y2={y(level.value)} stroke="var(--psg-muted)" strokeDasharray="5 4" strokeWidth={1.5} />}
          {series.map(s => <path key={s.name} d={path(s.data)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
          {series.map(s => { const lw = lowOf(s.data); return lw < 0 ? null : <circle key={`${s.name}-low`} cx={x(lw)} cy={y(s.data[lw] as number)} r={4.5} fill={s.color} stroke="var(--psg-card-bg)" strokeWidth={2} />; })}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--psg-muted)" strokeWidth={1} />
              {series.map(s => s.data[hover] == null ? null : <circle key={s.name} cx={x(hover)} cy={y(s.data[hover] as number)} r={4} fill={s.color} stroke="var(--psg-card-bg)" strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {hover != null && (
          <div className="absolute top-1 pointer-events-none rounded border px-2 py-1 text-xs shadow" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)", left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}>
            <div className="text-white mb-0.5">w/c {fmtDate(dates[hover])}</div>
            {series.map(s => (
              <div key={s.name} className="flex items-center gap-1.5 whitespace-nowrap"><span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />{s.name}: <span className="text-white tabular-nums">{s.data[hover] == null ? "–" : fmtMoney(s.data[hover] as number, { whole: true })}</span></div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
