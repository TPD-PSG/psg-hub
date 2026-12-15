"use client";

// Assets stage 2 (15 Dec 2026): an asset's checks on its page: each one's state, when it's due, the last
// results with certificates; log a result, add a check, change how often, take one off.
import { useEffect, useState } from "react";
import { confirmDialog, promptDialog } from "@/components/Dialogs";
import { CHECK_KINDS, type CheckStatus } from "@/lib/assetChecksCore";
import { fmtDate } from "@/lib/format";
import { CheckBadge, LogForm } from "./CheckBits";
import { btn, btnMain, card, inp, lbl, muted, send } from "./ui";

type Rec = { id: number; doneAt: string; passed: boolean; doneBy: string | null; notes: string | null; nextDue: string | null; certName: string | null };
export type CheckRow = { id: number; kind: string; label: string; intervalMonths: number; name: string; status: CheckStatus; due: string | null; records: Rec[] };

export default function AssetChecks({ assetId, onChange }: { assetId: number; onChange?: () => void }) {
  const [checks, setChecks] = useState<CheckRow[] | null>(null);
  const [logging, setLogging] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [n, setN] = useState({ kind: "pat", label: "", intervalMonths: "12" });
  useEffect(() => { fetch(`/api/assets/${assetId}/checks`).then(r => (r.ok ? r.json() : null)).then(j => setChecks(j?.checks ?? [])).catch(() => setChecks([])); }, [assetId]);
  const done = (j: { checks: unknown[] } | null) => { if (j) { setChecks(j.checks as CheckRow[]); onChange?.(); } };

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const j = await send(`/api/assets/${assetId}/checks`, "POST", { ...n, intervalMonths: Number(n.intervalMonths) });
    if (j) { done(j); setAdding(false); }
  }
  async function often(c: CheckRow) {
    const v = await promptDialog(`How many months between each ${c.name}? (now ${c.intervalMonths})`, { placeholder: String(c.intervalMonths), confirmLabel: "Save" });
    if (v == null || !v.trim()) return;
    done(await send(`/api/asset-checks/${c.id}`, "PATCH", { intervalMonths: Number(v) }));
  }
  async function remove(c: CheckRow) {
    if (!(await confirmDialog(`Take ${c.name} off this asset? Its past results stay in the history.`, { confirmLabel: "Take it off" }))) return;
    done(await send(`/api/asset-checks/${c.id}`, "PATCH", { archived: true }));
  }

  return (
    <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Checks">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-white m-0">Checks</h2>
        {!adding && <button type="button" onClick={() => setAdding(true)} style={btn}>Add a check</button>}
      </div>
      {adding && (
        <form onSubmit={add} className="flex flex-wrap gap-2 items-end">
          <label className={lbl}>Kind
            <select value={n.kind} onChange={e => { const k = CHECK_KINDS.find(x => x[0] === e.target.value); setN(x => ({ ...x, kind: e.target.value, intervalMonths: String(k?.[2] ?? 12) })); }} style={{ ...inp, width: 230 }}>
              {CHECK_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className={lbl}>{n.kind === "other" ? "Name it" : "Detail (optional)"}<input value={n.label} onChange={e => setN(x => ({ ...x, label: e.target.value }))} style={{ ...inp, width: 200 }} maxLength={80} required={n.kind === "other"} /></label>
          <label className={lbl}>Every (months)<input value={n.intervalMonths} onChange={e => setN(x => ({ ...x, intervalMonths: e.target.value }))} inputMode="numeric" style={{ ...inp, width: 90 }} /></label>
          <button type="submit" style={btnMain}>Add</button><button type="button" onClick={() => setAdding(false)} style={btn}>Cancel</button>
        </form>
      )}
      {!checks ? <p className="text-sm m-0" style={muted}>Loading…</p> : checks.length === 0 ? <p className="text-sm m-0" style={muted}>No checks for this asset. Add one if it needs PAT testing, a service or an inspection.</p> : checks.map(c => (
        <div key={c.id} className="flex flex-col gap-2 border-t pt-2" style={{ borderColor: "#22307A" }}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <strong className="text-white">{c.name}</strong><CheckBadge s={c.status} />
            <span style={muted}>every {c.intervalMonths} month{c.intervalMonths === 1 ? "" : "s"}{c.due ? ` · due ${fmtDate(c.due)}` : ""}{c.records[0] ? ` · last ${fmtDate(c.records[0].doneAt)}${c.records[0].doneBy ? ` by ${c.records[0].doneBy}` : ""}` : ""}</span>
            <span className="ml-auto flex gap-2">
              {logging !== c.id && <button type="button" onClick={() => setLogging(c.id)} style={btnMain}>Log a result</button>}
              {c.records.length > 0 && <button type="button" onClick={() => setOpen(open === c.id ? null : c.id)} className="text-xs underline" style={{ ...muted, background: "none", border: 0 }}>{open === c.id ? "Hide" : "Results"}</button>}
              <button type="button" onClick={() => often(c)} className="text-xs underline" style={{ ...muted, background: "none", border: 0 }}>How often</button>
              <button type="button" onClick={() => remove(c)} className="text-xs underline" style={{ ...muted, background: "none", border: 0 }}>Take off</button>
            </span>
          </div>
          {logging === c.id && <LogForm checkId={c.id} name={c.name} onDone={j => { done(j); setLogging(null); }} onCancel={() => setLogging(null)} />}
          {open === c.id && (
            <ul className="m-0 pl-4 text-sm flex flex-col gap-1">
              {c.records.map(r => (
                <li key={r.id}><span className="text-white">{fmtDate(r.doneAt)}: {r.passed ? "passed" : "failed"}</span>{r.doneBy ? ` · ${r.doneBy}` : ""}{r.notes ? ` · ${r.notes}` : ""}{r.certName && <> · <a href={`/api/asset-check-records/${r.id}`} target="_blank" rel="noreferrer" style={{ color: "#C9D2F0" }}>certificate</a></>}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}
