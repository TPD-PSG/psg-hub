"use client";
// Checking a supplier's statement (13 Dec 2026): upload it (CSV, or PDF read by the AI reader) and see,
// line by line, what matches the Hub's purchase invoices from that supplier and what doesn't.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { guessStatementCols, parseCsv, statementLines, type Row, type StCols, type StLine } from "@/lib/supplierStatementCore";
import { useFinanceViewOnly } from "./viewOnly";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1.5 text-sm text-white border";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const LABEL: Record<Row["status"], [string, string]> = {
  ok: ["Matches", "#10b981"], differs: ["Different amount", "#f87171"], not_in_hub: ["Not in the Hub", "#f59e0b"],
  paid_in_hub: ["We've paid it", "#60a5fa"], void_in_hub: ["Void in the Hub", "#f59e0b"], not_on_statement: ["Not on their statement", "#f59e0b"],
};
type Result = { supplier: { name: string }; rows: Row[]; theirBalance: number; ourBalance: number; problems: number };
const COL_LABELS: [keyof StCols, string][] = [["ref", "Invoice number"], ["date", "Date"], ["amount", "Amount"], ["debit", "Debit"], ["credit", "Credit"], ["type", "Type"]];

export default function SupplierStatementTab() {
  const viewOnly = useFinanceViewOnly();
  const [suppliers, setSuppliers] = useState<{ id: number; name: string }[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [csv, setCsv] = useState<{ header: string[]; rows: string[][] } | null>(null);
  const [cols, setCols] = useState<StCols | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch("/api/suppliers").then(r => r.ok ? r.json() : []).then((j: { id: number; name: string }[]) => setSuppliers(Array.isArray(j) ? j.map(s => ({ id: s.id, name: s.name })) : [])).catch(() => {});
  }, []);

  async function compare(lines: StLine[]) {
    if (!supplierId) { setErr("Pick the supplier first"); return; }
    setBusy("check");
    const r = await fetch("/api/finance/supplier-statements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ supplierId: Number(supplierId), lines }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setErr(j.error ?? "That didn't work"); setRes(null); return; }
    setErr(""); setRes(j);
  }
  async function upload(f: File | undefined) {
    setErr(""); setRes(null); setCsv(null);
    if (!f) return;
    if (!supplierId) { setErr("Pick the supplier first"); return; }
    if (f.name.toLowerCase().endsWith(".pdf")) {
      setBusy("read");
      const fd = new FormData(); fd.append("file", f);
      const r = await fetch("/api/finance/supplier-statements/read", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      setBusy("");
      if (!r.ok) { setErr(j.error ?? "Couldn't read it"); return; }
      await compare(j.lines);
      return;
    }
    const all = parseCsv(await f.text()).filter(r => r.some(c => c.trim()));
    if (all.length < 2) { setErr("No rows found in that file"); return; }
    const c = guessStatementCols(all[0]);
    setCsv({ header: all[0], rows: all.slice(1) }); setCols(c);
    if (c.ref >= 0 && (c.amount >= 0 || (c.debit >= 0 && c.credit >= 0))) await compare(statementLines(all.slice(1), c));
  }

  return (
    <div className="space-y-4">
      <p className="text-sm max-w-2xl" style={muted}>Check a supplier&apos;s statement against the Hub: upload it as a PDF or CSV and see which invoices match, which aren&apos;t in the Hub yet, which amounts differ, and which we&apos;ve already paid. Nothing is saved.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs" style={muted}>Supplier<br />
          <select className={inp} style={inpStyle} value={supplierId} onChange={e => { setSupplierId(e.target.value); setRes(null); setCsv(null); }}>
            <option value="">Pick a supplier…</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {!viewOnly && <label className={`text-sm cursor-pointer ${supplierId ? "text-blue-400" : "opacity-40 pointer-events-none"}`} style={supplierId ? undefined : muted}>{busy === "read" ? "Reading the PDF…" : "Upload the statement (PDF or CSV)…"}<input type="file" accept=".pdf,.csv,application/pdf,text/csv" className="sr-only" disabled={!supplierId || !!busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>}
      </div>
      {csv && cols && (
        <div className="flex flex-wrap items-end gap-3">
          {COL_LABELS.map(([k, label]) => (
            <label key={k} className="text-xs" style={muted}>{label}<br />
              <select className={inp} style={inpStyle} value={cols[k]} onChange={e => setCols({ ...cols, [k]: Number(e.target.value) })}>
                <option value={-1}>None</option>{csv.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
              </select>
            </label>
          ))}
          <button type="button" disabled={!!busy} onClick={() => compare(statementLines(csv.rows, cols))} className="px-3 py-1.5 rounded text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Check</button>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {res && (
        <section className="space-y-3" aria-label="Statement check">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span style={muted}>Their statement says we owe <b className="text-white">{fmtMoney(res.theirBalance)}</b></span>
            <span style={muted}>The Hub says <b className="text-white">{fmtMoney(res.ourBalance)}</b></span>
            <span style={{ color: res.problems ? "#f59e0b" : "#10b981" }}>{res.problems ? `${res.problems} to look at` : "Everything matches"}</span>
          </div>
          <div className="rounded-lg border overflow-x-auto" style={card}>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={muted}><th className="px-3 py-2">Invoice</th><th className="px-3 py-2">Date</th><th className="px-3 py-2 text-right">Theirs</th><th className="px-3 py-2 text-right">Hub</th><th className="px-3 py-2">What it means</th></tr></thead>
              <tbody>
                {res.rows.map((r, i) => (
                  <tr key={i} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-3 py-1.5 text-white">{r.ref}</td>
                    <td className="px-3 py-1.5 text-white whitespace-nowrap">{r.date ? fmtDate(r.date) : "-"}</td>
                    <td className="px-3 py-1.5 text-white text-right tabular-nums">{r.theirs == null ? "-" : fmtMoney(r.theirs)}</td>
                    <td className="px-3 py-1.5 text-white text-right tabular-nums">{r.ours == null ? "-" : fmtMoney(r.ours)}</td>
                    <td className="px-3 py-1.5"><span style={{ color: LABEL[r.status][1] }}>{LABEL[r.status][0]}</span> <span className="text-xs" style={muted}>{r.status === "ok" ? "" : r.note}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
