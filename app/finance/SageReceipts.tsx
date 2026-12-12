"use client";
// Payments from a Sage 50 report (13 Dec 2026, Toby). Finance export customer receipts from Sage as CSV
// and upload it here. The Hub guesses which columns hold the invoice number, amount and date (change them
// if it's wrong), shows what it would record, and records the matches as payments Sage already has.
import { useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { alertDialog } from "@/components/Dialogs";
import { guessCols, parseCsv, receiptsFrom, type Cols, type Verdict } from "@/lib/sageReceiptsCore";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1 text-sm text-white border";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const LABEL: Record<Verdict["status"], [string, string]> = {
  record: ["Will record", "#10b981"], already: ["Already in the Hub", "var(--psg-muted)"], paid: ["Already paid", "var(--psg-muted)"],
  no_invoice: ["No match", "#f59e0b"], void: ["Void invoice", "#f59e0b"], over: ["Check", "#f87171"],
};

export default function SageReceipts() {
  const [file, setFile] = useState<{ name: string; header: string[]; rows: string[][] } | null>(null);
  const [cols, setCols] = useState<Cols | null>(null);
  const [list, setList] = useState<Verdict[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function read(f: File | undefined) {
    setErr(""); setList(null);
    if (!f) return;
    if (f.size > 5e6) { setErr("That file is over 5 MB: export a shorter date range from Sage"); return; }
    const all = parseCsv(await f.text()).filter(r => r.some(c => c.trim()));
    if (all.length < 2) { setErr("No rows found: export the report from Sage as CSV"); return; }
    const c = guessCols(all[0]);
    setFile({ name: f.name, header: all[0], rows: all.slice(1) });
    setCols(c);
    if (c.ref >= 0 && c.amount >= 0 && c.date >= 0) await check(all.slice(1), c);
  }
  async function check(rows: string[][], c: Cols, apply = false) {
    const receipts = receiptsFrom(rows, c);
    if (!receipts.length) { setErr("No receipts found with those columns: pick the right ones below"); setList([]); return; }
    setBusy(true);
    const r = await fetch("/api/finance/sage/receipts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ receipts, apply }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "That didn't work"); return; }
    setErr("");
    setList(j.verdicts);
    if (apply) await alertDialog(`${j.recorded} payment${j.recorded === 1 ? "" : "s"} recorded. Sage has ${j.recorded === 1 ? "it" : "them"} already, so ${j.recorded === 1 ? "it isn't" : "they aren't"} sent back in the export.`);
  }
  const pick = (k: keyof Cols, label: string, optional = false) => file && cols && (
    <label className="text-xs" style={muted}>{label}<br />
      <select className={inp} style={inpStyle} value={cols[k] ?? -1} onChange={e => { const n = Number(e.target.value); const c = { ...cols, [k]: n < 0 && optional ? null : n }; setCols(c); setList(null); }}>
        {optional && <option value={-1}>None</option>}
        {!optional && cols[k] === -1 && <option value={-1}>Pick a column…</option>}
        {file.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
      </select>
    </label>
  );
  const toRecord = list?.filter(v => v.status === "record") ?? [];
  const ready = cols && cols.ref >= 0 && cols.amount >= 0 && cols.date >= 0;

  return (
    <section className="rounded-lg border p-4 space-y-3" style={card} aria-label="Payments from Sage">
      <h3 className="font-semibold text-white">Payments from Sage</h3>
      <p className="text-sm" style={muted}>Payments entered in Sage (bank receipts against customer invoices) can be brought into the Hub, so its invoices show as paid too. In Sage 50, export the customer receipts for a date range (for example the audit trail, or a customer activity report) as a CSV file, and upload it here. Receipts the Hub already has are skipped, so uploading the same report twice is safe.</p>
      <label className="text-sm text-blue-400 cursor-pointer inline-block">Upload a Sage CSV…<input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => { read(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {file && <p className="text-xs" style={muted}>{file.name}: {file.rows.length} rows</p>}
      {file && cols && (
        <div className="flex flex-wrap items-end gap-3">
          {pick("ref", "Invoice number")}{pick("amount", "Amount")}{pick("date", "Date")}{pick("type", "Type (only SR / SA rows used)", true)}
          <button type="button" disabled={!ready || busy} onClick={() => check(file.rows, cols)} className="px-3 py-1.5 rounded text-sm border disabled:opacity-40" style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Check</button>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {list && list.length > 0 && (
        <>
          <div className="overflow-x-auto max-h-96 overflow-y-auto rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={muted}><th className="px-3 py-2">Row</th><th className="px-3 py-2">Ref</th><th className="px-3 py-2">Date</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Invoice</th><th className="px-3 py-2">What happens</th></tr></thead>
              <tbody>
                {list.map(v => (
                  <tr key={v.line} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-3 py-1.5" style={muted}>{v.line}</td>
                    <td className="px-3 py-1.5 text-white">{v.ref}</td>
                    <td className="px-3 py-1.5 text-white whitespace-nowrap">{fmtDate(v.date)}</td>
                    <td className="px-3 py-1.5 text-white text-right tabular-nums">{fmtMoney(v.amount)}</td>
                    <td className="px-3 py-1.5 text-white">{v.number ? `${v.number} · ${v.party}` : "-"}</td>
                    <td className="px-3 py-1.5"><span style={{ color: LABEL[v.status][1] }}>{LABEL[v.status][0]}</span> <span className="text-xs" style={muted}>{v.note}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={!toRecord.length || busy} onClick={() => file && cols && check(file.rows, cols, true)} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-40" style={{ backgroundColor: "#10b981" }}>
              Record {toRecord.length} payment{toRecord.length === 1 ? "" : "s"} ({fmtMoney(toRecord.reduce((s, v) => s + v.amount, 0))})
            </button>
            <span className="text-xs" style={muted}>{list.length - toRecord.length} skipped</span>
          </div>
        </>
      )}
    </section>
  );
}
