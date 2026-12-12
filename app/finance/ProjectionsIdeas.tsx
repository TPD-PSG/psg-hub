"use client";
// Finance › Projections stage 6 (13 Dec 2026): the Purchase tests tab. "What if we buy …" ideas — paid all
// at once, deposit then balance, or on finance; VAT back with the next VAT quarter — saved (switch each in
// or out) or tried once without saving. A chart of the weekly cash as it is and with the ideas, the lowest
// point against a warning level, each idea's effect alone, and "Add to the projection" to make one real.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate, fmtMoney } from "@/lib/format";

type Low = { week: number; amount: number };
type Effect = { id: number; lowest: Low; yearEnd: number; inYear: number; afterYear: number; interest: number; depreciation: number };
type Idea = {
  id: number; name: string; nominalCode: string; partEntityId: number | null; price: number; vat: boolean; vatBack: boolean; way: "once" | "deposit" | "finance";
  week: number; depositPct: number | null; balanceWeek: number | null; deposit: number | null; monthly: number | null; months: number | null; firstPayWeek: number | null; depYears: number;
  on: boolean; appliedAt: string | null; effect: Effect;
};
type Test = {
  dates: string[]; warnBelow: number; anyOn: boolean;
  base: { closing: number[]; lowest: Low; yearEnd: number }; with: { closing: number[]; lowest: Low; yearEnd: number };
  quick: Omit<Effect, "id"> | null; ideas: Idea[];
};
type V = { id: number; canEdit: boolean; entityId: number; parts: { id: number; name: string }[]; settings: { vatWorked: boolean } };
type Nominal = { code: string; name: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const blue = { backgroundColor: "var(--psg-blue)" };
const red = "#f87171";
// series colours (validated for the dark card: lightness, chroma, colour-blind separation, contrast)
const AS_IT_IS = "#338ced", WITH_IDEAS = "#e76624";
const whole = (n: number) => fmtMoney(n, { whole: true });
const signed = (n: number) => (Math.round(n) === 0 ? "no change" : `${n > 0 ? "+" : "−"}${fmtMoney(Math.abs(n), { whole: true })}`);
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

async function send(url: string, method: string, body?: unknown): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  const d = await r?.json().catch(() => ({})) ?? {};
  return r?.ok ? { ok: true, data: d } : { ok: false, error: d.error ?? "That didn't work. Try again." };
}

function howPaid(i: Pick<Idea, "way" | "depositPct" | "deposit" | "monthly" | "months">) {
  if (i.way === "deposit") return `${i.depositPct}% deposit, then the balance`;
  if (i.way === "finance") return `${whole(i.deposit ?? 0)} deposit, then ${whole(i.monthly ?? 0)} × ${i.months} months`;
  return "All at once";
}

// ── the chart: weekly cash at the end of each week, as it is and with the ideas ──
function CashChart({ t, tried }: { t: Test; tried: boolean }) {
  const W = 800, H = 260, L = 64, R = 16, T = 12, B = 28;
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const n = t.dates.length;
  const series = [{ name: "As it is", color: AS_IT_IS, data: t.base.closing }, ...(t.anyOn ? [{ name: tried ? "With the ideas and this test" : "With the ideas", color: WITH_IDEAS, data: t.with.closing }] : [])];
  const all = [...series.flatMap(s => s.data), t.warnBelow, 0];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi === lo) { hi += 1000; lo -= 1000; }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const step = (() => { const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw; })();
  const ticks: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const x = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (d: number[]) => d.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  // a label for each month's first week, leaving out one that would sit on top of the last
  const months = t.dates.map((d, i) => ({ d, i })).filter(({ d, i }) => i === 0 || new Date(`${d}T00:00:00Z`).getUTCMonth() !== new Date(`${t.dates[i - 1]}T00:00:00Z`).getUTCMonth())
    .filter((m, k, all) => k === all.length - 1 || x(all[k + 1].i) - x(m.i) >= 34);
  const fmtK = (v: number) => (Math.abs(v) >= 1000 ? `£${Math.round(v / 1000).toLocaleString("en-GB")}k` : `£${Math.round(v)}`);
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
        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dashed" style={{ borderColor: "var(--psg-muted)" }} />Warn below {whole(t.warnBelow)}</span>
      </div>
      <div className="relative">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Cash at the end of each week: lowest ${whole(t.base.lowest.amount)} as it is${t.anyOn ? `, ${whole(t.with.lowest.amount)} with the ideas` : ""}`}
          onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {ticks.map(v => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--psg-card-border)" strokeWidth={v === 0 ? 1.5 : 1} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--psg-muted)">{fmtK(v)}</text>
            </g>
          ))}
          {months.map(({ d, i }) => <text key={d} x={x(i)} y={H - 8} fontSize="11" fill="var(--psg-muted)" textAnchor={i === 0 ? "start" : "middle"}>{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</text>)}
          <line x1={L} x2={W - R} y1={y(t.warnBelow)} y2={y(t.warnBelow)} stroke="var(--psg-muted)" strokeDasharray="5 4" strokeWidth={1.5} />
          {series.map(s => <path key={s.name} d={path(s.data)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
          {series.map(s => { const lw = s.data.indexOf(Math.min(...s.data)); return <circle key={`${s.name}-low`} cx={x(lw)} cy={y(s.data[lw])} r={4.5} fill={s.color} stroke="var(--psg-card-bg)" strokeWidth={2} />; })}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--psg-muted)" strokeWidth={1} />
              {series.map(s => <circle key={s.name} cx={x(hover)} cy={y(s.data[hover])} r={4} fill={s.color} stroke="var(--psg-card-bg)" strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {hover != null && (
          <div className="absolute top-1 pointer-events-none rounded border px-2 py-1 text-xs shadow" style={{ ...card, backgroundColor: "var(--psg-dark-bg)", left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}>
            <div className="text-white mb-0.5">w/c {fmtDate(t.dates[hover])}</div>
            {series.map(s => (
              <div key={s.name} className="flex items-center gap-1.5 whitespace-nowrap"><span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />{s.name}: <span className="text-white tabular-nums">{fmtMoney(s.data[hover], { whole: true })}</span></div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── the idea form: used for a quick test, a new idea and changing one ──
type Form = { name: string; nominalCode: string; partEntityId: number; price: string; vat: boolean; vatBack: boolean; way: Idea["way"]; week: number; depositPct: string; balanceWeek: number; deposit: string; monthly: string; months: string; firstPayWeek: number; depYears: number };
const formOf = (i: Idea | null, v: V, dates: string[], codes: Nominal[]): Form => {
  const now = Math.max(0, dates.findIndex(d => new Date(`${d}T00:00:00Z`).getTime() + 7 * 86400e3 > Date.now()));
  return i ? {
    name: i.name, nominalCode: i.nominalCode, partEntityId: i.partEntityId ?? v.entityId, price: String(i.price), vat: i.vat, vatBack: i.vatBack, way: i.way, week: i.week,
    depositPct: String(i.depositPct ?? 25), balanceWeek: i.balanceWeek ?? i.week, deposit: String(i.deposit ?? ""), monthly: String(i.monthly ?? ""), months: String(i.months ?? 36), firstPayWeek: i.firstPayWeek ?? i.week, depYears: i.depYears,
  } : { name: "", nominalCode: codes.find(c => c.code === "0020")?.code ?? codes[0]?.code ?? "", partEntityId: v.entityId, price: "", vat: true, vatBack: true, way: "once", week: now, depositPct: "25", balanceWeek: Math.min(dates.length - 1, now + 8), deposit: "", monthly: "", months: "36", firstPayWeek: Math.min(dates.length - 1, now + 4), depYears: 0 };
};
const bodyOf = (f: Form) => ({
  name: f.name, nominalCode: f.nominalCode, partEntityId: f.partEntityId, price: f.price.replace(/[£,\s]/g, ""), vat: f.vat, vatBack: f.vatBack, way: f.way, week: f.week, depYears: f.depYears,
  ...(f.way === "deposit" ? { depositPct: f.depositPct, balanceWeek: f.balanceWeek } : {}),
  ...(f.way === "finance" ? { deposit: f.deposit.replace(/[£,\s]/g, "") || "0", monthly: f.monthly.replace(/[£,\s]/g, ""), months: f.months, firstPayWeek: f.firstPayWeek } : {}),
});

function IdeaForm({ v, t, codes, editing, onTried, onSaved, onCancel }: { v: V; t: Test; codes: Nominal[]; editing: Idea | null; onTried: (t: Test) => void; onSaved: () => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState<Form>(() => formOf(editing, v, t.dates, codes));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, val: Form[K]) => setF(o => ({ ...o, [k]: val }));
  const weekOpts = t.dates.map((d, i) => <option key={i} value={i}>w/c {fmtDate(d)}</option>);
  const tryIt = async () => {
    setBusy(true); setErr("");
    const r = await send(`/api/finance/projections/versions/${v.id}/ideas?try=${encodeURIComponent(JSON.stringify(bodyOf(f)))}`, "GET");
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    onTried(r.data as unknown as Test);
  };
  const save = async () => {
    setBusy(true); setErr("");
    const r = editing
      ? await send(`/api/finance/projections/versions/${v.id}/ideas/${editing.id}`, "PATCH", bodyOf(f))
      : await send(`/api/finance/projections/versions/${v.id}/ideas`, "POST", bodyOf(f));
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    await onSaved();
  };
  const field = "flex flex-col gap-1 text-xs";
  return (
    <div className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="text-white font-semibold text-sm">{editing ? `Change ${editing.name}` : "Test a purchase"}</div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className={field} style={muted}>What
          <input className={inp} style={inpStyle} value={f.name} onChange={e => set("name", e.target.value)} maxLength={80} placeholder="e.g. New van" />
        </label>
        <label className={field} style={muted}>Price before VAT (£)
          <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={f.price} onChange={e => set("price", e.target.value)} />
        </label>
        <label className={field} style={muted}>Sage code
          <select className={inp} style={inpStyle} value={f.nominalCode} onChange={e => set("nominalCode", e.target.value)}>
            {codes.map(c => <option key={c.code} value={c.code}>{c.code} {c.name}</option>)}
          </select>
        </label>
        {v.parts.length > 1 && (
          <label className={field} style={muted}>Part of the company
            <select className={inp} style={inpStyle} value={f.partEntityId} onChange={e => set("partEntityId", Number(e.target.value))}>
              {v.parts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.vat} onChange={e => set("vat", e.target.checked)} /> VAT at 20% on top</label>
        {f.vat && <label className="flex items-center gap-2"><input type="checkbox" checked={f.vatBack} onChange={e => set("vatBack", e.target.checked)} /> VAT back with the next VAT quarter</label>}
      </div>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="text-xs mb-1" style={muted}>How it&apos;s paid</legend>
        {([["once", "All at once"], ["deposit", "Deposit, then the balance"], ["finance", "On finance (deposit, then monthly)"]] as const).map(([k, l]) => (
          <label key={k} className="flex items-center gap-2"><input type="radio" name="way" checked={f.way === k} onChange={() => set("way", k)} /> {l}</label>
        ))}
      </fieldset>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className={field} style={muted}>{f.way === "once" ? "Paid in" : "Bought (deposit paid) in"}
          <select className={inp} style={inpStyle} value={f.week} onChange={e => set("week", Number(e.target.value))}>{weekOpts}</select>
        </label>
        {f.way === "deposit" && <>
          <label className={field} style={muted}>Deposit (% of the price)
            <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={f.depositPct} onChange={e => set("depositPct", e.target.value)} />
          </label>
          <label className={field} style={muted}>Balance paid in
            <select className={inp} style={inpStyle} value={f.balanceWeek} onChange={e => set("balanceWeek", Number(e.target.value))}>{weekOpts}</select>
          </label>
        </>}
        {f.way === "finance" && <>
          <label className={field} style={muted}>Deposit before VAT (£)
            <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={f.deposit} onChange={e => set("deposit", e.target.value)} placeholder="0" />
          </label>
          <label className={field} style={muted}>Monthly payment (£)
            <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={f.monthly} onChange={e => set("monthly", e.target.value)} />
          </label>
          <label className={field} style={muted}>Number of months
            <input className={`${inp} text-right`} style={inpStyle} inputMode="numeric" value={f.months} onChange={e => set("months", e.target.value)} />
          </label>
          <label className={field} style={muted}>First monthly payment in
            <select className={inp} style={inpStyle} value={f.firstPayWeek} onChange={e => set("firstPayWeek", Number(e.target.value))}>{weekOpts}</select>
          </label>
        </>}
        <label className={field} style={muted}>Depreciation (for the P&amp;L note)
          <select className={inp} style={inpStyle} value={f.depYears} onChange={e => set("depYears", Number(e.target.value))}>
            <option value={0}>Not shown</option>{[2, 3, 4, 5, 6, 7, 8, 10, 15, 20].map(n => <option key={n} value={n}>Over {n} years</option>)}
          </select>
        </label>
      </div>
      {f.way === "finance" && <p className="text-xs" style={muted}>On finance, the VAT on the whole price is paid with the deposit (as hire purchase usually works); the monthly payments have no VAT.</p>}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !f.name.trim() || !f.price.trim()} onClick={() => void tryIt()} className={`${btn} border disabled:opacity-50`} style={{ ...border, color: "#fff" }}>{busy ? "…" : "Try it (nothing saved)"}</button>
        {v.canEdit && <button type="button" disabled={busy || !f.name.trim() || !f.price.trim()} onClick={() => void save()} className={`${btn} text-white disabled:opacity-50`} style={blue}>{editing ? "Save changes" : "Save the idea"}</button>}
        <button type="button" onClick={onCancel} className={btn} style={muted}>{editing ? "Cancel" : "Clear"}</button>
      </div>
    </div>
  );
}

export function PurchaseTests({ v, nominals, onChanged }: { v: V; nominals: Nominal[]; onChanged: () => Promise<void> }) {
  const [t, setT] = useState<Test | null>(null);
  const [tried, setTried] = useState(false);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<Idea | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [warnText, setWarnText] = useState("");
  const codes = useMemo(() => nominals.filter(n => Number(n.code) < 1000), [nominals]);
  const load = useCallback(async () => {
    const r = await fetch(`/api/finance/projections/versions/${v.id}/ideas`).catch(() => null);
    if (!r?.ok) { setErr("Couldn't work out the purchase tests."); return; }
    const d = await r.json() as Test;
    setErr(""); setT(d); setTried(false); setWarnText(String(d.warnBelow));
  }, [v.id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the tests when the version changes
  useEffect(() => { void load(); }, [load, v]);
  if (err) return <p className="text-sm text-red-400 rounded-lg border p-4" style={card}>{err}</p>;
  if (!t) return <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>Working out the purchase tests…</p>;

  const act = async (url: string, method: string, body?: unknown) => { const r = await send(url, method, body); if (!r.ok) { setErr(r.error); return false; } await load(); return true; };
  const base = `/api/finance/projections/versions/${v.id}/ideas`;
  const below = (l: Low) => l.amount < t.warnBelow;
  const warn = (label: string, l: Low) => below(l) && (
    <p className="text-sm" style={{ color: red }} role="status">⚠ {label} cash goes below {whole(t.warnBelow)}: lowest {whole(l.amount)} in w/c {fmtDate(t.dates[l.week])}.</p>
  );
  const saveWarn = async () => {
    const n = Number(warnText.replace(/[£,\s]/g, ""));
    if (!Number.isFinite(n) || n === t.warnBelow) { setWarnText(String(t.warnBelow)); return; }
    const r = await send(`/api/finance/projections/versions/${v.id}`, "PATCH", { warnBelow: n });
    if (!r.ok) { setErr(r.error); return; }
    await load();
  };
  const addToProjection = async (i: Idea) => {
    if (!(await confirmDialog(`Add "${i.name}" to this version as ordinary lines? ${i.way === "finance" ? "It adds the purchase, the finance coming in and the monthly payments." : "It adds the purchase (with its VAT)."} Save as new version first if you want to keep this one as it is.`, { confirmLabel: "Add to the projection" }))) return;
    if (await act(`${base}/${i.id}/apply`, "POST")) await onChanged();
  };
  const del = async (i: Idea) => {
    if (!(await confirmDialog(`Delete the idea "${i.name}"?`, { danger: true, confirmLabel: "Delete" }))) return;
    await act(`${base}/${i.id}`, "DELETE");
  };
  const stat = (label: string, s: { lowest: Low; yearEnd: number }, color: string) => (
    <div className="rounded border p-3 space-y-1" style={card}>
      <div className="flex items-center gap-1.5 text-xs" style={muted}><span className="inline-block w-3 h-0.5 rounded" style={{ backgroundColor: color }} />{label}</div>
      <div className="text-sm"><span style={muted}>Lowest </span><span className="text-lg font-semibold" style={{ color: below(s.lowest) ? red : "#fff" }}>{whole(s.lowest.amount)}</span><span className="text-xs" style={muted}> w/c {short(t.dates[s.lowest.week])}</span></div>
      <div className="text-sm"><span style={muted}>Year end </span><span className="text-white">{whole(s.yearEnd)}</span></div>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="text-xs max-w-3xl" style={muted}>
        Test what buying something would do to the cash, without changing the projection. Saved ideas switched on are added together as &quot;With the ideas&quot;; <span className="text-white">Try it</span> adds a purchase to them once, without saving.
        VAT back follows the version&apos;s VAT quarters. When you decide, <span className="text-white">Add to the projection</span> makes an idea into ordinary lines.
      </p>
      <div className="rounded-lg border p-4 space-y-3" style={card}>
        <div className="grid sm:grid-cols-3 gap-3">
          {stat("As it is", t.base, AS_IT_IS)}
          {t.anyOn ? stat(tried ? "With the ideas and this test" : "With the ideas", t.with, WITH_IDEAS) : <div className="rounded border p-3 text-sm" style={{ ...card, ...muted }}>Switch an idea on, or try one, to compare.</div>}
          <div className="rounded border p-3 space-y-1 text-sm" style={card}>
            <label className="flex flex-col gap-1 text-xs" style={muted}>Warn when cash goes below (£)
              <input className={`${inp} w-32 text-right`} style={inpStyle} inputMode="decimal" disabled={!v.canEdit} value={warnText} onChange={e => setWarnText(e.target.value)} onBlur={() => void saveWarn()} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            </label>
            {t.anyOn && <div><span style={muted}>Difference at the lowest </span><span className="text-white">{signed(t.with.lowest.amount - t.base.lowest.amount)}</span></div>}
          </div>
        </div>
        {warn("As it is,", t.base.lowest)}
        {t.anyOn && warn(tried ? "With the ideas and this test," : "With the ideas,", t.with.lowest)}
        <CashChart t={t} tried={tried} />
        {tried && t.quick && (
          <p className="text-sm" style={muted}>This test on its own: cash out this year {whole(t.quick.inYear)}{t.quick.afterYear ? `, ${whole(t.quick.afterYear)} after the year` : ""}; lowest {whole(t.quick.lowest.amount)} ({signed(t.quick.lowest.amount - t.base.lowest.amount)}).
            {t.quick.depreciation ? ` P&L this year: ${whole(t.quick.depreciation)} depreciation.` : ""}{t.quick.interest ? ` Finance costs ${whole(t.quick.interest)} more than the price over the deal.` : ""}
            <button type="button" onClick={() => void load()} className="ml-2 underline">Clear the test</button></p>
        )}
      </div>

      <div className="rounded-lg border overflow-x-auto" style={card}>
        <table className="w-full text-sm">
          <caption className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide" style={muted}>Saved ideas</caption>
          <thead><tr className="text-xs text-left" style={muted}>
            <th scope="col" className="px-3 py-1.5 font-medium">On</th><th scope="col" className="px-3 py-1.5 font-medium">Idea</th>
            <th scope="col" className="px-3 py-1.5 font-medium text-right">Price</th><th scope="col" className="px-3 py-1.5 font-medium text-right">Cash out this year</th>
            <th scope="col" className="px-3 py-1.5 font-medium text-right">Lowest point alone</th><th scope="col" className="px-3 py-1.5 font-medium text-right">Year end alone</th>
            <th scope="col" className="px-3 py-1.5 font-medium">P&amp;L</th>
          </tr></thead>
          <tbody>
            {t.ideas.map(i => (
              <tr key={i.id} className="border-t align-top" style={{ ...border, opacity: i.appliedAt ? 0.65 : 1 }}>
                <td className="px-3 py-2">{i.appliedAt ? <span className="text-xs" style={muted}>–</span>
                  : <input type="checkbox" aria-label={`Include ${i.name}`} disabled={!v.canEdit} checked={i.on} onChange={e => void act(`${base}/${i.id}`, "PATCH", { on: e.target.checked })} />}</td>
                <td className="px-3 py-2 min-w-[16rem]">
                  <div className="text-white">{i.name}{i.appliedAt && <span className="ml-2 text-xs" style={{ color: "#4ade80" }}>In the projection</span>}</div>
                  <div className="text-xs" style={muted}>{howPaid(i)} · w/c {short(t.dates[i.week])} · {i.nominalCode}{i.vat ? (i.vatBack ? " · VAT back" : " · VAT not claimed") : " · no VAT"}</div>
                  {v.canEdit && (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {!i.appliedAt && <>
                        <button type="button" onClick={() => { setEditing(i); setFormKey(k => k + 1); }} className="underline" style={muted}>Change</button>
                        <button type="button" onClick={() => void addToProjection(i)} className="underline text-white">Add to the projection</button>
                      </>}
                      <button type="button" onClick={() => void del(i)} className="underline" style={{ color: red }}>Delete</button>
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{whole(i.price)}</td>
                <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{whole(i.effect.inYear)}{i.effect.afterYear ? <div className="text-xs" style={muted}>{whole(i.effect.afterYear)} after</div> : null}</td>
                {i.appliedAt
                  ? <td colSpan={2} className="px-3 py-2 text-xs text-right" style={muted}>Already in &quot;As it is&quot;</td>
                  : <>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap"><span style={{ color: below(i.effect.lowest) ? red : undefined }}>{whole(i.effect.lowest.amount)}</span><div className="text-xs" style={muted}>{signed(i.effect.lowest.amount - t.base.lowest.amount)}</div></td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{whole(i.effect.yearEnd)}<div className="text-xs" style={muted}>{signed(i.effect.yearEnd - t.base.yearEnd)}</div></td>
                  </>}
                <td className="px-3 py-2 text-xs" style={muted}>{i.effect.depreciation ? <div>{whole(i.effect.depreciation)} depreciation</div> : null}{i.effect.interest ? <div>{whole(i.effect.interest)} finance cost</div> : null}{!i.effect.depreciation && !i.effect.interest ? "–" : null}</td>
              </tr>
            ))}
            {!t.ideas.length && <tr><td colSpan={7} className="px-3 py-3" style={muted}>No saved ideas yet: test one below and save it.</td></tr>}
          </tbody>
        </table>
      </div>

      <IdeaForm key={formKey} v={v} t={t} codes={codes} editing={editing}
        onTried={d => { setT(d); setTried(true); }}
        onSaved={async () => { setEditing(null); setFormKey(k => k + 1); await load(); }}
        onCancel={() => { setEditing(null); setFormKey(k => k + 1); if (tried) void load(); }} />
      {!v.settings.vatWorked && <p className="text-xs" style={muted}>This version doesn&apos;t work out its VAT, so adding an idea to the projection also adds its VAT back as a VAT line.</p>}
    </div>
  );
}
