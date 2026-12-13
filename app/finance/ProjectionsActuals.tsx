"use client";
// Finance › Projections (13 Dec 2026, extras): the "Actual so far" tab. The weeks that are over, side by side
// — projected, actual, difference — by month and by Sage code, from the Hub's records and the Wise feed; and
// the cash from the real bank balance on, against the projection's own line. Nothing in the projection changes.
// 13 Dec 2026: "From Sage" — an uploaded Sage export against the P&L (ProjectionsSageActuals.tsx).
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SERIES_COLORS, WeeklyChart } from "./ProjectionsChart";
import { SageActuals, type SageData } from "./ProjectionsSageActuals";
import { RollIn } from "./ProjectionsRollIn";

type Row = { dir: "in" | "out"; code: string | null; name: string | null; projected: number; actual: number; diff: number };
type Month = { month: string; projIn: number; projOut: number; actIn: number; actOut: number };
type Actuals = {
  weeks: number; through: string | null; dates: string[]; months: Month[]; rows: Row[]; movements: number;
  totals: { projIn: number; projOut: number; actIn: number; actOut: number };
  unmatched: { in: number; out: number; count: number };
  bank: { amount: number; asOf: string } | null;
  sage: SageData;
  alertDrift?: number; warnBelow?: number;
  cash: { week: number; asOf: string; amount: number; closing: (number | null)[]; lowest: { week: number; amount: number }; yearEnd: number; projectedYearEnd: number | null; projectedAtBank: number | null } | null;
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const [COL_PROJ, COL_REAL] = SERIES_COLORS;
const whole = (n: number) => fmtMoney(n, { whole: true });
const signed = (n: number) => (Math.round(n) === 0 ? "–" : `${n > 0 ? "+" : "−"}${fmtMoney(Math.abs(n), { whole: true })}`);
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
// more money in is good; more money out is bad
const tone = (n: number, dir: "in" | "out") => (Math.round(n) === 0 ? undefined : (n > 0) === (dir === "in") ? "#4ade80" : "#f87171");

export function ActualsView({ v, dates, closing, onSaved }: { v: { id: number; label?: string; canEdit?: boolean; mayEdit?: boolean }; dates: string[]; closing: number[]; onSaved?: (newId: number) => void }) {
  const [a, setA] = useState<Actuals | null>(null);
  const [err, setErr] = useState("");
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    void fetch(`/api/finance/projections/versions/${v.id}/actuals`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!live) return;
      if (!r.ok) { setErr(d.error ?? "Couldn't load the actual figures."); return; }
      setErr(""); setA(d);
    }).catch(() => live && setErr("Couldn't load the actual figures."));
    return () => { live = false; };
  }, [v.id, again]);

  if (err) return <p className="text-sm text-red-400" role="alert">{err}</p>;
  if (!a) return <p className="text-sm" style={muted}>Loading the actual figures…</p>;

  const t = a.totals;
  const head = (label: string, right = true) => <th scope="col" className={`px-3 py-1.5 font-medium ${right ? "text-right" : "text-left"}`}>{label}</th>;
  const fig = (n: number, cls = "text-white") => <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${cls}`}>{whole(n)}</td>;
  const diff = (n: number, dir: "in" | "out") => <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap" style={{ color: tone(n, dir) ?? "var(--psg-muted)" }}>{signed(n)}</td>;
  const rowsIn = a.rows.filter(r => r.dir === "in"), rowsOut = a.rows.filter(r => r.dir === "out");

  return (
    <div className="space-y-4">
      <p className="text-sm" style={muted}>
        The real money so far against the projection: nothing in the projection changes. Actual figures come from the Wise feed (coded by the invoice, expense or
        Sage code each line is matched to) and payments recorded on invoices that no bank line covers. Like the bank, they include VAT.
      </p>

      {a.weeks === 0 ? (
        <div className="rounded-lg border p-4 text-sm" style={{ ...card, ...muted }}>This year hasn&apos;t started yet, so there&apos;s nothing to compare. The cash from the real bank balance is below.</div>
      ) : (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <caption className="text-left px-3 pt-3 pb-1 text-white font-medium">
              So far: {a.weeks} week{a.weeks === 1 ? "" : "s"}, to the week of {fmtDate(a.through!)}
            </caption>
            <thead><tr style={muted}>{head("", false)}{head("Projected")}{head("Actual")}{head("Difference")}</tr></thead>
            <tbody>
              <tr className="border-t" style={border}><th scope="row" className="px-3 py-1.5 text-left font-normal" style={muted}>Money in</th>{fig(t.projIn)}{fig(t.actIn)}{diff(t.actIn - t.projIn, "in")}</tr>
              <tr className="border-t" style={border}><th scope="row" className="px-3 py-1.5 text-left font-normal" style={muted}>Money out</th>{fig(t.projOut)}{fig(t.actOut)}{diff(t.actOut - t.projOut, "out")}</tr>
              <tr className="border-t" style={border}><th scope="row" className="px-3 py-1.5 text-left font-medium text-white">Net</th>{fig(t.projIn - t.projOut)}{fig(t.actIn - t.actOut)}{diff((t.actIn - t.actOut) - (t.projIn - t.projOut), "in")}</tr>
            </tbody>
          </table>
          {a.unmatched.count > 0 && (
            <p className="px-3 pb-3 text-xs" style={muted}>
              {a.unmatched.count} bank line{a.unmatched.count === 1 ? "" : "s"} not matched or coded yet ({whole(a.unmatched.in)} in, {whole(a.unmatched.out)} out): they count in the totals, under &ldquo;Not coded yet&rdquo; below.
              Match them on Finance › Reconciliation › Bank (Wise) to put them on their Sage codes.
            </p>
          )}
        </div>
      )}

      {a.cash && (
        <div className="rounded-lg border p-3 space-y-2" style={card}>
          <h3 className="text-white font-medium">Cash from the real bank balance</h3>
          <p className="text-sm" style={muted}>
            The bank had <span className="text-white">{whole(a.cash.amount)}</span> on {fmtDate(a.cash.asOf)}
            {a.cash.projectedAtBank != null && <> (the projection had {whole(a.cash.projectedAtBank)} for that week: {signed(a.cash.amount - a.cash.projectedAtBank)})</>}.
            From there, with the projection&apos;s weeks, the year ends at <span className="text-white">{whole(a.cash.yearEnd)}</span>
            {a.cash.projectedYearEnd != null && <> instead of {whole(a.cash.projectedYearEnd)}</>}; the lowest point is {whole(a.cash.lowest.amount)} in the week of {fmtDate(dates[a.cash.lowest.week])}.
          </p>
          <WeeklyChart label="Weekly cash: the projection and from the real bank balance" dates={dates}
            series={[{ name: "Projection", color: COL_PROJ, data: closing }, { name: "From the bank balance", color: COL_REAL, data: a.cash.closing }]} />
        </div>
      )}
      {!a.cash && <p className="text-sm" style={muted}>No bank balance in this year yet (Cash flow › bank balance, or the Wise feed), so the cash can&apos;t run from the real figure.</p>}

      {a.months.length > 0 && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <caption className="text-left px-3 pt-3 pb-1 text-white font-medium">By month (a week counts in its Thursday&apos;s month)</caption>
            <thead><tr style={muted}>{head("Month", false)}{head("In: projected")}{head("In: actual")}{head("Difference")}{head("Out: projected")}{head("Out: actual")}{head("Difference")}</tr></thead>
            <tbody>
              {a.months.map(m => (
                <tr key={m.month} className="border-t" style={border}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal text-white whitespace-nowrap">{monthName(m.month)}</th>
                  {fig(m.projIn)}{fig(m.actIn)}{diff(m.actIn - m.projIn, "in")}{fig(m.projOut)}{fig(m.actOut)}{diff(m.actOut - m.projOut, "out")}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {a.rows.length > 0 && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <caption className="text-left px-3 pt-3 pb-1 text-white font-medium">By Sage code, biggest difference first</caption>
            <thead><tr style={muted}>{head("Sage code", false)}{head("Projected")}{head("Actual")}{head("Difference")}</tr></thead>
            {([["Money in", rowsIn], ["Money out", rowsOut]] as const).map(([label, rows]) => rows.length > 0 && (
              <tbody key={label}>
                <tr className="border-t" style={border}><th colSpan={4} scope="colgroup" className="px-3 pt-3 pb-1 text-left text-xs uppercase tracking-wide" style={muted}>{label}</th></tr>
                {rows.map(r => (
                  <tr key={`${r.dir}${r.code}`} className="border-t" style={border}>
                    <th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{r.code ? <>{r.code}{r.name && <span style={muted}> · {r.name}</span>}</> : <span style={muted}>Not coded yet</span>}</th>
                    {fig(r.projected)}{fig(r.actual)}{diff(r.diff, r.dir)}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <RollIn id={v.id} label={v.label ?? "This version"} mayEdit={!!v.mayEdit} onSaved={onSaved} />
      <AlertLevel id={v.id} canEdit={!!v.canEdit} drift={a.alertDrift ?? 0} warnBelow={a.warnBelow ?? 0} />
      <SageActuals id={v.id} canEdit={!!v.canEdit} sage={a.sage} onChanged={() => setAgain(n => n + 1)} />
    </div>
  );
}

/** The Monday warning's level for the year (13 Dec 2026): how far the real money so far may drift. */
function AlertLevel({ id, canEdit, drift, warnBelow }: { id: number; canEdit: boolean; drift: number; warnBelow: number }) {
  const [text, setText] = useState(drift ? String(drift) : "");
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState<{ company: string; text: string }[] | null>(null);
  const check = async () => { const r = await fetch("/api/finance/projections/alerts").catch(() => null); const d = r?.ok ? await r.json() : null; setNow(d?.items ?? []); };
  const save = async () => {
    const n = text.trim() === "" ? 0 : Number(text.replace(/[£,\s]/g, ""));
    if (!Number.isFinite(n) || n < 0) { setMsg("Give a figure of £0 or more"); return; }
    if (n === drift) return;
    const r = await fetch(`/api/finance/projections/versions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ alertDrift: n }) }).catch(() => null);
    setMsg(r?.ok ? "Saved" : "That didn't save");
  };
  return (
    <div className="rounded-lg border p-4 space-y-2 text-sm" style={card}>
      <div className="text-white font-semibold text-sm">Monday warning</div>
      <p className="text-xs" style={muted}>
        Each Monday the Hub checks the main version of the year you&apos;re in, for each company, and tells everyone who can open Projections (in the Hub, and by email if they choose)
        when the cash from today on goes below {whole(warnBelow)} (the warning level on the Purchase tests tab), or when the real money so far is further from the projection than this:
      </p>
      <label className="flex items-center gap-2 text-xs" style={muted}>Warn when the real money is out by £
        <input className="rounded px-2 py-1 text-sm text-white border w-28 text-right" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} inputMode="decimal" disabled={!canEdit}
          value={text} placeholder="off" onChange={e => { setText(e.target.value); setMsg(""); }} onBlur={() => void save()} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        or more (blank or 0 = off; shared by every version of the year)
      </label>
      {msg && <p className="text-xs" style={muted} role="status">{msg}</p>}
      <button type="button" className="text-xs underline" style={muted} onClick={() => void check()}>What would it say today?</button>
      {now && (now.length ? <ul className="text-xs list-disc pl-5" style={{ color: "#fbbf24" }}>{now.map((i, k) => <li key={k}>{i.text}</li>)}</ul> : <p className="text-xs" style={{ color: "#4ade80" }}>Nothing to warn about today.</p>)}
    </div>
  );
}
