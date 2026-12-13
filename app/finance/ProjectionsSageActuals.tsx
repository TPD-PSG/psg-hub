"use client";
// Finance › Projections (13 Dec 2026): "From Sage" on the Actual so far tab — upload a Sage nominal
// transactions export and see Sage's P&L figures for the whole months it covers against the projection's
// P&L, by Sage code and by month. Shared by every version of the year; a new upload replaces the last.
import { useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";

export type SageRow = { code: string; name: string | null; section: "sales" | "cos" | "overheads"; projected: number; sage: number; diff: number };
type Totals = { sales: number; cos: number; overheads: number; net: number };
export type SageData = {
  file: string; at: string | null; by: string | null; from: string | null; to: string; transactions: number;
  months: number; through: string | null; rows: SageRow[]; projected: Totals; sage: Totals; byMonth: { month: string; projected: number; sage: number }[];
} | null;

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const whole = (n: number) => fmtMoney(n, { whole: true });
const signed = (n: number) => (Math.round(n) === 0 ? "–" : `${n > 0 ? "+" : "−"}${fmtMoney(Math.abs(n), { whole: true })}`);
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const LABEL = { sales: "Sales", cos: "Cost of sales", overheads: "Overheads" } as const;
// more sales is good; more costs is bad
const tone = (n: number, good: boolean) => (Math.round(n) === 0 ? "var(--psg-muted)" : (n > 0) === good ? "#4ade80" : "#f87171");
const readFile = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

export function SageActuals({ id, canEdit, sage, onChanged }: { id: number; canEdit: boolean; sage: SageData; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const send = async (method: "POST" | "DELETE", file?: File) => {
    setBusy(true); setErr(""); setNote("");
    const body = file ? JSON.stringify({ file: await readFile(file), fileName: file.name }) : undefined;
    const r = await fetch(`/api/finance/projections/versions/${id}/sage-actuals`, { method, headers: { "Content-Type": "application/json" }, body }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(d.error ?? "That didn't work. Try again."); return; }
    if (file) setNote(`Read ${d.rows} transactions on ${d.codes} Sage codes, ${fmtDate(d.from)} to ${fmtDate(d.to)}${d.skipped ? ` (${d.skipped} rows couldn't be read)` : ""}.`);
    onChanged();
  };
  const upload = canEdit && (
    <label className={`${btn} inline-block cursor-pointer text-white`} style={{ backgroundColor: "var(--psg-blue)" }}>
      {busy ? "Reading…" : sage ? "Upload a newer export" : "Upload a Sage export"}
      <input type="file" accept=".csv,.xlsx,text/csv" className="sr-only" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send("POST", f); }} />
    </label>
  );
  const th = (t: string, right = true) => <th scope="col" className={`px-3 py-1.5 font-medium ${right ? "text-right" : "text-left"}`}>{t}</th>;
  const fig = (n: number, strong = false) => <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${strong ? "font-semibold text-white" : "text-white"}`}>{whole(n)}</td>;
  const dif = (n: number, good: boolean, strong = false) => <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${strong ? "font-semibold" : ""}`} style={{ color: tone(n, good) }}>{signed(n)}</td>;

  return (
    <div className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-white font-semibold text-sm">From Sage</div>
        {upload}
      </div>
      <p className="text-xs" style={muted}>
        Sage&apos;s own P&amp;L figures against the projection&apos;s P&amp;L: export <b>Nominal Activity</b> (or a transaction list) from Sage 50 as a CSV, from the start of the year,
        with the Date, N/C and Debit and Credit (or Net) columns. Only whole months are compared. Sage counts invoices when they&apos;re dated, so a month can differ
        from the projection (which counts money when it&apos;s paid) without anything being wrong. Shared by every version of this year.
      </p>
      {note && <p className="text-xs" style={{ color: "#4ade80" }} role="status">{note}</p>}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      {!sage ? <p className="text-sm" style={muted}>No Sage figures yet.</p> : sage.months === 0 ? (
        <p className="text-sm" style={muted}>The export ({sage.file}) runs to {fmtDate(sage.to)}, which doesn&apos;t finish a month of this year yet.</p>
      ) : (
        <>
          <p className="text-xs" style={muted}>
            {sage.file}: {sage.transactions} transactions, {sage.from ? fmtDate(sage.from) : "?"} to {fmtDate(sage.to)}; compared to {sage.through ? fmtDate(sage.through) : ""} ({sage.months} whole month{sage.months === 1 ? "" : "s"}).
            {sage.at ? ` Uploaded ${fmtDate(sage.at.slice(0, 10))}${sage.by ? ` by ${sage.by}` : ""}.` : ""}{" "}
            {canEdit && <button type="button" disabled={busy} className="underline" onClick={() => void send("DELETE")}>Take these off</button>}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
            {(["sales", "cos", "overheads", "net"] as const).map(k => {
              const d = sage.sage[k] - sage.projected[k], good = k === "sales" || k === "net";
              return (
                <div key={k} className="rounded border p-2" style={card}>
                  <div className="text-xs" style={muted}>{k === "net" ? "Profit before tax" : LABEL[k]}, Sage</div>
                  <div className="text-white text-lg font-semibold">{whole(sage.sage[k])}</div>
                  <div className="text-xs" style={{ color: tone(d, good) }}>{signed(d)} against {whole(sage.projected[k])} projected</div>
                </div>
              );
            })}
          </div>
          <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 items-start">
            <div className="rounded border overflow-x-auto" style={border}>
              <table className="w-full text-sm">
                <thead><tr className="text-xs" style={muted}>{th("Sage code", false)}{th("Projected")}{th("Sage")}{th("Difference")}</tr></thead>
                {(["sales", "cos", "overheads"] as const).map(sec => {
                  const rs = sage.rows.filter(r => r.section === sec);
                  if (!rs.length) return null;
                  return (
                    <tbody key={sec}>
                      <tr><th scope="rowgroup" colSpan={4} className="px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={muted}>{LABEL[sec]}</th></tr>
                      {rs.map(r => (
                        <tr key={r.code} className="border-t" style={border}>
                          <th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{r.code}{r.name && <span style={muted}> · {r.name}</span>}</th>
                          {fig(r.projected)}{fig(r.sage)}{dif(r.diff, sec === "sales")}
                        </tr>
                      ))}
                    </tbody>
                  );
                })}
              </table>
            </div>
            <div className="rounded border overflow-x-auto" style={border}>
              <table className="w-full text-sm">
                <thead><tr className="text-xs" style={muted}>{th("Profit by month", false)}{th("Projected")}{th("Sage")}</tr></thead>
                <tbody>
                  {sage.byMonth.map(m => <tr key={m.month} className="border-t" style={border}><th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{monthName(m.month)}</th>{fig(m.projected)}{fig(m.sage)}</tr>)}
                  <tr className="border-t" style={border}><th scope="row" className="px-3 py-1.5 text-left font-semibold text-white">So far</th>{fig(sage.projected.net, true)}{fig(sage.sage.net, true)}</tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
