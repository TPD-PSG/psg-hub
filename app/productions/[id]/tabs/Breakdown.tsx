"use client";

// Schedule breakdown (17 Dec 2026, Toby: "within schedule we want the ability to create a simple
// breakdown version"): days down the side, Morning / Afternoon / Evening / Overnight across, free
// text in each cell, like the fit-up and tech breakdowns kept in Excel. Several per production
// (fit-up, tech, tour week…), each saved as a whole, exported to PDF or Excel.
import { useEffect, useState } from "react";
import ExportMenu from "@/components/ExportMenu";
import { confirmDialog } from "@/components/Dialogs";
import { exportBreakdownPDF, exportBreakdownXLSX } from "@/lib/exports";
import { SESSIONS, SESSION_LABEL, daysBetween, longDay, nextDate, type BreakdownRow, type Session } from "@/lib/scheduleBreakdown";
import { inp, inpStyle, sendJson } from "../shared";

type Breakdown = { id: number; name: string; overnight: boolean; rows: BreakdownRow[]; updatedAt: string };
const muted = { color: "var(--psg-muted)" };
const cellInput = "w-full bg-transparent text-white text-xs text-center leading-snug resize-none focus:outline-none focus:ring-1 focus:ring-blue-500 rounded px-1 py-1 uppercase placeholder:normal-case";
const lines = (v: string | null | undefined) => Math.max(2, (v ?? "").split("\n").length);

export default function Breakdowns({ productionId, productionName, logoUrl }: { productionId: number; productionName: string; logoUrl?: string | null }) {
  const base = `/api/productions/${productionId}/breakdowns`;
  const [list, setList] = useState<Breakdown[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Breakdown | null>(null); // the open one, as edited
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [making, setMaking] = useState<{ name: string; from: string; to: string; overnight: boolean } | null>(null);

  useEffect(() => {
    fetch(base).then(r => (r.ok ? r.json() : [])).then((l: Breakdown[]) => {
      setList(l);
      if (l.length) { setOpenId(l[0].id); setDraft(l[0]); }
    }).catch(() => setList([]));
  }, [base]);

  const edit = (f: (d: Breakdown) => Breakdown) => { setDraft(d => (d ? f(d) : d)); setDirty(true); };
  const setRow = (i: number, patch: Partial<BreakdownRow>) => edit(d => ({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const insert = (at: number, row: BreakdownRow) => edit(d => ({ ...d, rows: [...d.rows.slice(0, at), row, ...d.rows.slice(at)] }));

  async function leaveOk() {
    return !dirty || await confirmDialog("This breakdown has changes that aren't saved. Leave without saving?", { confirmLabel: "Leave", danger: true });
  }
  async function open(b: Breakdown) {
    if (b.id === openId || !(await leaveOk())) return;
    setOpenId(b.id); setDraft(b); setDirty(false); setError("");
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!making || !(await leaveOk())) return;
    setBusy(true); setError("");
    try {
      const r = await sendJson(base, "POST", making);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't work. Try again."); return; }
      setList(l => [...(l ?? []), d]); setOpenId(d.id); setDraft(d); setDirty(false); setMaking(null);
    } finally { setBusy(false); }
  }
  async function save() {
    if (!draft) return;
    setBusy(true); setError("");
    try {
      const r = await sendJson(`${base}/${draft.id}`, "PATCH", { name: draft.name, overnight: draft.overnight, rows: draft.rows });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save. Try again."); return; }
      setList(l => (l ?? []).map(x => (x.id === d.id ? d : x))); setDraft(d); setDirty(false);
    } finally { setBusy(false); }
  }
  async function remove() {
    if (!draft || !(await confirmDialog(`Delete the breakdown "${draft.name}"? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    const r = await fetch(`${base}/${draft.id}`, { method: "DELETE" });
    if (!r.ok) { setError("That didn't delete. Try again."); return; }
    const rest = (list ?? []).filter(x => x.id !== draft.id);
    setList(rest); setOpenId(rest[0]?.id ?? null); setDraft(rest[0] ?? null); setDirty(false);
  }
  function act(i: number, what: string) {
    if (!draft) return;
    const r = draft.rows[i];
    if (what === "allday") setRow(i, r.allDay != null ? { allDay: null } : { allDay: [r.morning, r.afternoon, r.evening].filter(Boolean).join("\n") || "DAY OFF", morning: null, afternoon: null, evening: null });
    if (what === "day") insert(i + 1, { date: nextDate(draft.rows, i) });
    if (what === "label") insert(i + 1, { label: "" });
    if (what === "gap") insert(i + 1, { spacer: true });
    if (what === "up" && i > 0) edit(d => { const rows = [...d.rows]; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; return { ...d, rows }; });
    if (what === "down" && i < draft.rows.length - 1) edit(d => { const rows = [...d.rows]; [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; return { ...d, rows }; });
    if (what === "delete") edit(d => ({ ...d, rows: d.rows.filter((_, j) => j !== i) }));
  }

  if (!list) return null;
  const cols: Session[] = draft?.overnight ? [...SESSIONS] : SESSIONS.filter(s => s !== "overnight");
  const preview = making?.from && making.to ? daysBetween(making.from, making.to).filter(r => r.date).length : 0;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <h3 className="text-sm font-semibold text-white">Breakdown</h3>
        <div className="flex items-center gap-2 flex-wrap">
          {list.map(b => (
            <button key={b.id} type="button" onClick={() => open(b)} aria-pressed={b.id === openId}
              className="text-xs px-3 py-1.5 rounded border" style={b.id === openId ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{b.name}</button>
          ))}
          <button type="button" onClick={() => setMaking({ name: list.length ? "" : "Fit-up and tech", from: "", to: "", overnight: true })}
            className="text-xs px-3 py-1.5 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>+ New breakdown</button>
        </div>
      </div>

      {making && (
        <form onSubmit={create} className="rounded-lg border p-4 mb-3 space-y-3" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs" style={muted}>Name<input required maxLength={80} value={making.name} onChange={e => setMaking({ ...making, name: e.target.value })} placeholder="e.g. Fit-up and tech" className={`${inp} mt-1`} style={inpStyle} /></label>
            <label className="block text-xs" style={muted}>First day<input type="date" value={making.from} onChange={e => setMaking({ ...making, from: e.target.value })} className={`${inp} mt-1`} style={inpStyle} /></label>
            <label className="block text-xs" style={muted}>Last day<input type="date" min={making.from || undefined} value={making.to} onChange={e => setMaking({ ...making, to: e.target.value })} className={`${inp} mt-1`} style={inpStyle} /></label>
          </div>
          <label className="flex items-center gap-2 text-xs" style={muted}><input type="checkbox" checked={making.overnight} onChange={e => setMaking({ ...making, overnight: e.target.checked })} /> Overnight column</label>
          <p className="text-xs" style={muted}>{preview ? `A row for each of the ${preview} days, with a gap after each Sunday. You can add label rows (like "Pre Rig Day 1") and more days after.` : "Pick the first and last day to start with a row for each day, or leave them blank to start empty."}</p>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="text-xs px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Create breakdown</button>
            <button type="button" onClick={() => setMaking(null)} className="text-xs px-3 py-1.5" style={muted}>Cancel</button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="text-sm text-red-300 mb-2">{error}</p>}

      {!draft ? (!making && <p className="text-sm" style={muted}>No breakdown yet. A breakdown is a simple grid: days down the side, Morning, Afternoon, Evening and Overnight across.</p>) : (
        <div className="rounded-lg border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
          <div className="flex items-center gap-3 flex-wrap px-3 py-2 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
            <input aria-label="Breakdown name" maxLength={80} value={draft.name} onChange={e => edit(d => ({ ...d, name: e.target.value }))} className="bg-transparent text-white font-semibold text-sm border-b border-transparent focus:border-blue-500 focus:outline-none min-w-0" />
            <label className="flex items-center gap-1.5 text-xs" style={muted}><input type="checkbox" checked={draft.overnight} onChange={e => edit(d => ({ ...d, overnight: e.target.checked }))} /> Overnight column</label>
            <span className="flex-1" />
            <span className="text-xs" style={muted} role="status">{dirty ? "Changes not saved" : "Saved"}</span>
            <button type="button" onClick={save} disabled={!dirty || busy} className="text-xs px-3 py-1.5 rounded text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
            <button type="button" onClick={() => {
              const w = window.open("", "_blank");
              if (!w) { setError("Your browser blocked the print tab. Allow pop-ups for the Hub, or use Export PDF and print that."); return; }
              w.document.title = `Printing ${draft.name}…`;
              exportBreakdownPDF(productionName, draft, logoUrl, w).catch(() => { w.close(); setError("That didn't print. Try Export PDF instead."); });
            }} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Print</button>
            <ExportMenu actions={[
              { label: "Export PDF", onClick: () => exportBreakdownPDF(productionName, draft, logoUrl) },
              { label: "Export Excel", onClick: () => void exportBreakdownXLSX(productionName, draft) },
            ]} />
            <button type="button" onClick={remove} className="text-xs text-red-400 hover:text-red-300">Delete</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs" style={{ minWidth: draft.overnight ? 880 : 720 }}>
              <thead>
                <tr>
                  <th className="p-2 w-[190px]" />
                  {cols.map(c => <th key={c} className="p-2 font-bold tracking-wider text-white">{SESSION_LABEL[c].toUpperCase()}</th>)}
                  <th className="p-2 w-[44px]"><span className="sr-only">Row</span></th>
                </tr>
              </thead>
              <tbody>
                {draft.rows.map((r, i) => (
                  <tr key={i} className="border-t align-middle" style={{ borderColor: "var(--psg-card-border)" }}>
                    {r.spacer ? (
                      <td colSpan={cols.length + 1} className="h-3 p-0" aria-label="Gap" />
                    ) : (<>
                      <td className="p-1.5 border-r" style={{ borderColor: "var(--psg-card-border)" }}>
                        <div className="flex flex-col gap-1 items-center text-center">
                          <input aria-label={`Row ${i + 1} label`} value={r.label ?? ""} onChange={e => setRow(i, { label: e.target.value })} placeholder="Label (optional)" maxLength={80} className="w-full bg-transparent text-white text-xs text-center focus:outline-none focus:ring-1 focus:ring-blue-500 rounded px-1" />
                          <input aria-label={`Row ${i + 1} date`} type="date" value={r.date ?? ""} onChange={e => setRow(i, { date: e.target.value || null })} className="bg-transparent text-xs text-center focus:outline-none focus:ring-1 focus:ring-blue-500 rounded px-1" style={muted} />
                          {r.date && <span className="text-white text-[11px]">{longDay(r.date)}</span>}
                          <input aria-label={`Row ${i + 1} note`} value={r.note ?? ""} onChange={e => setRow(i, { note: e.target.value })} placeholder="Note, e.g. TBC" maxLength={80} className="w-full bg-transparent text-white font-bold text-xs text-center focus:outline-none focus:ring-1 focus:ring-blue-500 rounded px-1" />
                        </div>
                      </td>
                      {r.allDay != null ? (<>
                        <td colSpan={3} className="p-1.5 border-r" style={{ borderColor: "var(--psg-card-border)" }}>
                          <textarea aria-label={`Row ${i + 1} whole day`} rows={lines(r.allDay)} maxLength={600} value={r.allDay} onChange={e => setRow(i, { allDay: e.target.value })} className={`${cellInput} italic`} />
                        </td>
                        {draft.overnight && <td className="p-1.5 border-r" style={{ borderColor: "var(--psg-card-border)" }}><textarea aria-label={`Row ${i + 1} overnight`} rows={lines(r.overnight)} maxLength={600} value={r.overnight ?? ""} onChange={e => setRow(i, { overnight: e.target.value })} className={cellInput} /></td>}
                      </>) : cols.map(c => (
                        <td key={c} className="p-1.5 border-r" style={{ borderColor: "var(--psg-card-border)" }}>
                          <textarea aria-label={`Row ${i + 1} ${SESSION_LABEL[c]}`} rows={lines(r[c])} maxLength={600} value={r[c] ?? ""} onChange={e => setRow(i, { [c]: e.target.value })} className={cellInput} />
                        </td>
                      ))}
                    </>)}
                    <td className="p-1 text-center">
                      <select aria-label={`Row ${i + 1}: more`} value="" onChange={e => act(i, e.target.value)} className="w-9 rounded text-xs text-white border cursor-pointer" style={inpStyle}>
                        <option value="">⋯</option>
                        {!r.spacer && <option value="allday">{r.allDay != null ? "Split into sessions" : "Whole day (e.g. Day off)"}</option>}
                        <option value="day">Add a day below</option>
                        <option value="label">Add a label row below</option>
                        <option value="gap">Add a gap below</option>
                        {i > 0 && <option value="up">Move up</option>}
                        {i < draft.rows.length - 1 && <option value="down">Move down</option>}
                        <option value="delete">Delete row</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-3 flex-wrap px-3 py-2 border-t text-xs" style={{ borderColor: "var(--psg-card-border)" }}>
            <button type="button" onClick={() => insert(draft.rows.length, { date: nextDate(draft.rows, draft.rows.length - 1) })} className="text-blue-400 hover:text-blue-300">+ Add a day</button>
            <button type="button" onClick={() => insert(draft.rows.length, { label: "" })} className="text-blue-400 hover:text-blue-300">+ Add a label row</button>
            <button type="button" onClick={() => insert(draft.rows.length, { spacer: true })} className="text-blue-400 hover:text-blue-300">+ Add a gap</button>
            <span className="flex-1" />
            <span style={muted}>Use ⋯ on a row for a whole-day row (like Day off), moving it, or adding rows under it.</span>
          </div>
        </div>
      )}
    </div>
  );
}
