"use client";
// Finance › Projections (13 Dec 2026): "New Sage code" under a Sage code picker. Adds the code to the Hub's
// one nominal list (as it is in Sage) and picks it. fits says which codes suit the picker (e.g. income is
// 4000–4999); a code that doesn't suit is refused here with the range, as the line itself would be.
// The import offers it as "+ New Sage code…" in each line's picker.
import { useState } from "react";
import type { Nominal } from "@/lib/nominalCore";

const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };

/** The codes a cash-grid section takes, in words (matches codeFits in projectionsCore). */
export const SECTION_RANGE: Record<string, string> = {
  income: "4000–4999", cost_of_sales: "5000–6999", overhead: "6000–8999 (or 1102)", investment: "0001–0999 (fixed assets)", tax: "2000–2999", debt: "2000–2999",
};

export function NewSageCode({ fits, range, onAdded, startOpen = false, initialCode = "", initialName = "", onCancel, entityId }: {
  fits: (code: string) => boolean; range: string; onAdded: (n: Nominal) => void;
  /** the projection's company: the code goes on its Sage list (TWS has its own) */
  entityId?: number | null;
  /** the import opens it straight away, filled in with the workbook's code and the line's name */
  startOpen?: boolean; initialCode?: string; initialName?: string; onCancel?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(initialName);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-xs underline self-start" style={{ color: "var(--psg-blue)" }}>+ New Sage code</button>;
  const add = async () => {
    const c = code.trim();
    if (!/^\d{4,8}$/.test(c)) { setErr("A Sage code is 4 to 8 numbers, like 7400"); return; }
    if (!fits(c)) { setErr(`${c} doesn't suit here: use ${range}`); return; }
    setBusy(true); setErr("");
    const r = await fetch("/api/finance/projections/nominal-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c, name, entityId }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(d.error ?? "Couldn't add that code."); return; }
    onAdded({ code: d.code, name: d.name, active: true } as Nominal);
    setOpen(false); setCode(""); setName("");
  };
  return (
    <div className="rounded border p-2 space-y-2 max-w-md sticky left-0" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="flex flex-col gap-1 text-xs" style={muted}>New code
          <input className={`${inp} w-24`} style={inpStyle} inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} placeholder={range.split("–")[0]} aria-label="New Sage code" />
        </label>
        <label className="flex flex-col gap-1 text-xs flex-1 min-w-40" style={muted}>Name, as in Sage
          <input className={inp} style={inpStyle} value={name} onChange={e => setName(e.target.value)} maxLength={80} aria-label="New Sage code name" />
        </label>
        <button type="button" disabled={busy} onClick={() => void add()} className="rounded px-3 py-1 text-sm text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Adding…" : "Add"}</button>
        <button type="button" onClick={() => { setOpen(false); setErr(""); onCancel?.(); }} className="text-xs underline" style={muted}>Cancel</button>
      </div>
      <p className="text-xs" style={muted}>It goes on the Hub&apos;s one list of Sage codes (Sage 50 export › Nominal codes), so add it in Sage too. Here: {range}.</p>
      {err && <p className="text-xs text-red-400" role="alert">{err}</p>}
    </div>
  );
}
