"use client";
// Finance › Projections (13 Dec 2026): "Roll the real figures in", on the Actual so far tab. Shows what it would
// do (from the roll-in route's preview), then saves it as the year's next version and opens that.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { promptDialog } from "@/components/Dialogs";

type Sum = { yearEnd: number; lowest: { amount: number; date: string | null }; profit: number; afterTax: number | null };
type Preview = { weeks: number; through: string | null; changed: number; added: { name: string; code: string; total: number }[]; uncoded: { in: number; out: number }; before: Sum; after: Sum };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const red = "#f87171";
const whole = (n: number) => fmtMoney(n, { whole: true });

export function RollIn({ id, label, mayEdit, onSaved }: { id: number; label: string; mayEdit: boolean; onSaved?: (newId: number) => void }) {
  const [p, setP] = useState<Preview | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch(`/api/finance/projections/versions/${id}/roll-in`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) { if (d) setP(d); else setErr("Couldn't work out the real figures."); } }).catch(() => live && setErr("Couldn't work out the real figures."));
    return () => { live = false; };
  }, [id]);
  const save = async () => {
    const want = await promptDialog(`Save ${label} with the real figures to w/c ${p?.through ? fmtDate(p.through) : ""} as a new version? ${label} stays as it is. Its name:`, { confirmLabel: "Save as new version", placeholder: `${label} + real` });
    if (want === null) return;
    setBusy(true); setErr("");
    const r = await fetch(`/api/finance/projections/versions/${id}/roll-in`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: want }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(d.error ?? "Couldn't save it."); return; }
    onSaved?.(Number(d.versionId));
  };
  const row = (name: string, a: number | null, b: number | null) => (
    <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
      <th scope="row" className="py-1 pr-3 text-left font-normal" style={muted}>{name}</th>
      <td className="py-1 px-2 text-right tabular-nums" style={{ color: (a ?? 0) < 0 ? red : undefined }}>{a == null ? "–" : whole(a)}</td>
      <td className="py-1 px-2 text-right tabular-nums text-white" style={{ color: (b ?? 0) < 0 ? red : undefined }}>{b == null ? "–" : whole(b)}</td>
    </tr>
  );
  return (
    <div className="rounded-lg border p-4 space-y-2 text-sm" style={card}>
      <div className="text-white font-semibold text-sm">Roll the real figures in</div>
      <p className="text-xs" style={muted}>
        Makes a re-forecast: a new version with the real money in the weeks that are over (each line takes the real money on its Sage code; a line with none gets £0 for those weeks)
        and this version&apos;s figures for the weeks still to come. VAT in the real weeks is the VAT really paid. This version stays as it is.
      </p>
      {err && <p className="text-xs text-red-400" role="alert">{err}</p>}
      {!p && !err && <p className="text-xs" style={muted}>Working it out…</p>}
      {p && !p.weeks && <p className="text-xs" style={muted}>None of this version&apos;s weeks are over yet.</p>}
      {p && p.weeks > 0 && <>
        <p className="text-xs" style={muted}>
          {p.weeks} week{p.weeks === 1 ? "" : "s"} to w/c {p.through ? fmtDate(p.through) : "–"}: {p.changed} line{p.changed === 1 ? "" : "s"} change
          {p.added.length ? `, and ${p.added.length} new line${p.added.length === 1 ? "" : "s"} for real money on codes this version doesn't have (${p.added.map(a => a.name).join("; ")})` : ""}.
          {(p.uncoded.in || p.uncoded.out) ? ` Bank lines not coded yet (${whole(p.uncoded.in)} in, ${whole(p.uncoded.out)} out) go on 9998 Suspense: code them on Reconciliation first for a better picture.` : ""}
        </p>
        <table className="text-sm"><thead><tr className="text-xs" style={muted}><th /><th scope="col" className="px-2 text-right font-medium">Now</th><th scope="col" className="px-2 text-right font-medium">With the real figures</th></tr></thead>
          <tbody>
            {row("Cash at the end", p.before.yearEnd, p.after.yearEnd)}
            {row("Lowest point", p.before.lowest.amount, p.after.lowest.amount)}
            {row("Profit before tax", p.before.profit, p.after.profit)}
            {row("Profit after tax", p.before.afterTax, p.after.afterTax)}
          </tbody>
        </table>
        {mayEdit && <button type="button" disabled={busy} onClick={() => void save()} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save as a new version with the real figures"}</button>}
      </>}
    </div>
  );
}
