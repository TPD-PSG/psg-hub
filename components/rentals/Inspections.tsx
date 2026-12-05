"use client";
// Inspections on rental kit (3 Dec 2026): the checks a product needs (set on Kit), and a chip for
// where one unit stands on each (due, overdue, never done, failed).
import { useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { api } from "@/components/rentals/shared";
import { muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";

export const CHECK_KINDS: Record<string, string> = { pat: "PAT test", loler: "LOLER examination", visual: "Visual inspection", service: "Service", calibration: "Calibration", other: "Other" };
export type Check = { id: number; kind: string; label: string | null; intervalMonths: number };
export type CheckState = { checkId: number; name: string; kind: string; lastDone: string | null; passed: boolean | null; nextDue: string | null; doneBy: string | null; state: "ok" | "soon" | "overdue" | "never" | "failed" };

const dt = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const short = (c: { kind: string; name: string }) => (c.kind === "pat" ? "PAT" : c.kind === "loler" ? "LOLER" : c.name);
const bad = { background: "var(--tws-bad-bg)", color: "var(--tws-bad-ink)" }, warn = { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" };

/** One chip per check: what it says, and its tone. */
export function checkChip(c: CheckState): { text: string; style: React.CSSProperties } {
  switch (c.state) {
    case "failed": return { text: `${short(c)} failed${c.lastDone ? ` ${dt(c.lastDone)}` : ""}`, style: bad };
    case "overdue": return { text: `${short(c)} overdue (due ${dt(c.nextDue!)})`, style: bad };
    case "never": return { text: `No ${short(c)} on record`, style: warn };
    case "soon": return { text: `${short(c)} due ${dt(c.nextDue!)}`, style: warn };
    default: return { text: `${short(c)} ✓ to ${c.nextDue ? dt(c.nextDue) : "—"}`, style: { color: "var(--tws-muted)" } };
  }
}

export function CheckChips({ checks }: { checks: CheckState[] }) {
  if (!checks.length) return null;
  return <span className="flex gap-1 flex-wrap mt-1">{checks.map(c => { const x = checkChip(c); return <span key={c.checkId} className="text-[11px] font-semibold px-1.5 py-0.5" style={x.style} title={c.doneBy ? `Last done by ${c.doneBy}` : undefined}>{x.text}</span>; })}</span>;
}

type Row = { id?: number; kind: string; label: string; months: string };

/** The checks a product needs, with an editor. */
export function ProductChecks({ productId, checks, onSaved }: { productId: number; checks: Check[]; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const start = () => setRows(checks.map(c => ({ id: c.id, kind: c.kind, label: c.label ?? "", months: String(c.intervalMonths) })));
  async function save() {
    if (!rows) return;
    const gone = checks.filter(c => !rows.some(r => r.id === c.id));
    if (gone.length && !(await confirmDialog(`Take off ${gone.map(g => CHECK_KINDS[g.kind] ?? g.kind).join(", ")}? Every unit's results for ${gone.length === 1 ? "it" : "them"} are deleted too.`, { danger: true, confirmLabel: "Take off" }))) return;
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let r: unknown;
    try { r = await api(`/api/rentals/products/${productId}/checks`, "PUT", { checks: rows.map(x => ({ id: x.id, kind: x.kind, label: x.label, intervalMonths: Number(x.months) })) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return; }
    finally { setBusy(false); }
    if (r) { setRows(null); onSaved(); }
  }
  const set = (i: number, p: Partial<Row>) => setRows(rs => rs!.map((r, j) => (j === i ? { ...r, ...p } : r)));
  if (!rows) return (
    <div className="flex gap-2 items-center flex-wrap text-sm">
      <span className="font-bold">Inspections</span>
      {checks.length ? checks.map(c => <span key={c.id} style={muted}>{c.kind === "other" ? c.label : CHECK_KINDS[c.kind]}{c.kind !== "other" && c.label ? ` (${c.label})` : ""} every {c.intervalMonths} month{c.intervalMonths === 1 ? "" : "s"}</span>).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, <span key={`s${i}`} style={muted}>·</span>, x] : [x]), [])
        : <span style={muted}>None needed</span>}
      <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={start}>{checks.length ? "Change" : "+ Add inspections"}</button>
    </div>
  );
  return (
    <div className="flex flex-col gap-2 p-3" style={{ background: "var(--tws-tint)" }} aria-label="Inspections">
      <span className="text-sm font-semibold">Inspections every unit needs</span>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2 items-end flex-wrap">
          <div><label style={lbl} htmlFor={`ck-k${i}`}>Check</label><select id={`ck-k${i}`} style={{ ...input, width: "auto" }} value={r.kind} onChange={e => set(i, { kind: e.target.value })}>
            {Object.entries(CHECK_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label style={lbl} htmlFor={`ck-l${i}`}>{r.kind === "other" ? "Name" : "Note (optional)"}</label><input id={`ck-l${i}`} style={{ ...input, width: 160 }} maxLength={60} value={r.label} onChange={e => set(i, { label: e.target.value })} /></div>
          <div><label style={lbl} htmlFor={`ck-m${i}`}>Every (months)</label><input id={`ck-m${i}`} style={{ ...input, width: 80 }} inputMode="numeric" value={r.months} onChange={e => set(i, { months: e.target.value })} /></div>
          <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => setRows(rs => rs!.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setRows(rs => [...rs!, { kind: rs!.some(x => x.kind === "pat") ? "visual" : "pat", label: "", months: "12" }])}>+ Add a check</button>
      <div className="flex gap-2"><button type="button" disabled={busy} style={btnSolid} onClick={save}>Save</button><button type="button" style={btnLine} onClick={() => setRows(null)}>Cancel</button></div>
    </div>
  );
}
