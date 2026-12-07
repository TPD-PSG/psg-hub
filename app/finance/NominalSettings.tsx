// Finance › Sage 50 export › Nominal codes (7 Dec 2026): each expense category's default code, and the nominal
// list itself (from PSG's Sage 50 list): rename, hide or add a code. View-only Finance can look, not change.
"use client";
import { useEffect, useMemo, useState } from "react";
import NominalSelect, { loadNominals } from "@/components/NominalSelect";
import type { Nominal } from "@/lib/nominalCore";
import { EXPENSE_CATEGORIES, cap } from "./financeTypes";
import { useFinanceViewOnly } from "./viewOnly";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "rounded px-2 py-1 text-sm text-white border";
const fieldStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

export default function NominalSettings() {
  const viewOnly = useFinanceViewOnly();
  const [codes, setCodes] = useState<Nominal[] | null>(null);
  const [cats, setCats] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState({ code: "", name: "" });
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    fetch("/api/finance/nominal-codes?all=1").then(r => r.json()).then(d => { if (live) { setCodes(d.codes ?? []); setCats(d.categories ?? {}); } }).catch(() => setMsg({ ok: false, text: "Couldn't load the nominal list" }));
    return () => { live = false; };
  }, []);

  async function save(body: object, done: string) {
    setMsg(null);
    const r = await fetch("/api/finance/nominal-codes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save" }); return false; }
    setCodes(d.codes); setCats(d.categories); setMsg({ ok: true, text: done });
    void loadNominals(true); // the pickers on this page see the change
    return true;
  }

  const shown = useMemo(() => {
    const w = q.trim().toLowerCase();
    return (codes ?? []).filter(n => !w || n.code.startsWith(w) || n.name.toLowerCase().includes(w));
  }, [codes, q]);

  return (
    <section className="rounded-lg border p-4 space-y-4" style={card} aria-label="Nominal codes">
      <div>
        <h3 className="font-semibold text-white">Nominal codes</h3>
        <p className="text-xs mt-1" style={muted}>Expenses, purchase invoices and sales invoice lines are coded to these, and each goes to Sage on its code. A purchase invoice with no code uses its supplier&apos;s; anything else with none uses the sales or purchase code above.</p>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-400" : "text-red-400"}`}>{msg.text}</p>}

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wider mb-2" style={muted}>Expense categories</h4>
        <div className="grid sm:grid-cols-2 gap-2">
          {EXPENSE_CATEGORIES.map(c => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <span className="w-28 shrink-0 text-white">{cap(c)}</span>
              <NominalSelect ariaLabel={`${cap(c)} nominal code`} value={cats[c] ?? null} disabled={viewOnly} side="cost" blankLabel="None"
                onChange={v => void save({ categories: { [c]: v } }, `${cap(c)} expenses now default to ${v ?? "no code"}`)} className={field + " flex-1 min-w-0"} style={fieldStyle} />
            </label>
          ))}
        </div>
        <p className="text-xs mt-2" style={muted}>A new expense starts with its category&apos;s code. Changing one here doesn&apos;t change expenses already coded.</p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-medium uppercase tracking-wider" style={muted}>The list ({codes?.length ?? "…"})</h4>
          <input type="search" aria-label="Search nominal codes" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a code or name" className={field} style={fieldStyle} />
        </div>
        {!viewOnly && (
          <form className="flex flex-wrap gap-2 mb-3" onSubmit={async e => { e.preventDefault(); if (await save({ codes: [{ code: adding.code.trim(), name: adding.name.trim() }] }, `${adding.code.trim()} added`)) setAdding({ code: "", name: "" }); }}>
            <input aria-label="New code" value={adding.code} onChange={e => setAdding(a => ({ ...a, code: e.target.value }))} placeholder="Code, e.g. 7607" inputMode="numeric" className={field + " w-32"} style={fieldStyle} />
            <input aria-label="New code's name" value={adding.name} onChange={e => setAdding(a => ({ ...a, name: e.target.value }))} placeholder="Name, as in Sage" className={field + " flex-1 min-w-[12rem]"} style={fieldStyle} />
            <button type="submit" disabled={!adding.code.trim() || !adding.name.trim()} className="px-3 py-1 rounded text-sm font-medium text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>Add a code</button>
          </form>
        )}
        <div className="max-h-96 overflow-y-auto rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
          <table className="w-full text-sm">
            <tbody>
              {shown.map(n => (
                <tr key={n.code} className="border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)", opacity: n.active === false ? 0.5 : 1 }}>
                  <td className="px-3 py-1.5 font-mono text-white w-20">{n.code}</td>
                  <td className="px-3 py-1.5">
                    {viewOnly ? <span className="text-white">{n.name}</span> : (
                      <input aria-label={`${n.code} name`} value={names[n.code] ?? n.name} onChange={e => setNames(m => ({ ...m, [n.code]: e.target.value }))}
                        onBlur={() => { const v = (names[n.code] ?? n.name).trim(); if (v && v !== n.name) void save({ codes: [{ code: n.code, name: v }] }, `${n.code} renamed`); }}
                        className="w-full bg-transparent text-white rounded px-1 border border-transparent hover:border-[var(--psg-card-border)] focus:border-[var(--psg-card-border)]" />
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    {!viewOnly && <button type="button" onClick={() => void save({ codes: [{ code: n.code, active: n.active === false }] }, n.active === false ? `${n.code} shows again` : `${n.code} hidden from the pickers`)} className="text-xs text-blue-400 hover:text-blue-300">{n.active === false ? "Show" : "Hide"}</button>}
                  </td>
                </tr>
              ))}
              {codes && !shown.length && <tr><td className="px-3 py-4 text-sm" style={muted}>No code matches.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs mt-2" style={muted}>Hidden codes stay on anything already coded to them, but can&apos;t be picked again. Balance-sheet codes (below 4000 and 9000 up) are on the list but never offered in the pickers.</p>
      </div>
    </section>
  );
}
