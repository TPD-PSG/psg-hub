"use client";
// Hub Settings → Approval limits (13 Dec 2026): who can approve and pay alone, and how much everyone else
// can approve on their own. Over someone's limit, their OK waits for someone whose limit covers it.
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";

type Person = { id: number; name: string; admin: boolean; viewOnly: boolean; payAlone: boolean; limit: number | null };
type Data = { listSet: boolean; ownerLimit: number; people: Person[]; history: { at: string; by: string; what: string }[] };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1 text-sm text-white border w-28";
const inpStyle = { backgroundColor: "var(--psg-input-bg, #0b1220)", borderColor: "var(--psg-card-border)" };

export default function ApprovalLimitsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [alone, setAlone] = useState<Set<number>>(new Set());
  const [limits, setLimits] = useState<Record<number, string>>({});
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const take = (x: Data) => {
    setD(x);
    setAlone(new Set(x.people.filter(p => p.payAlone).map(p => p.id)));
    setLimits(Object.fromEntries(x.people.map(p => [p.id, p.limit == null ? "" : String(p.limit)])));
    setOwner(String(x.ownerLimit));
  };
  useEffect(() => { fetch("/api/admin/approval-limits").then(r => (r.ok ? r.json() : null)).then(x => { if (x) take(x); }).catch(() => {}); }, []);
  if (!d) return null;

  async function save() {
    setBusy(true); setSaved(false);
    const r = await fetch("/api/admin/approval-limits", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payAlone: [...alone], limits, ownerLimit: owner }) });
    setBusy(false);
    const j = await r.json().catch(() => null);
    if (!r.ok) { await alertDialog(j?.error ?? "That didn't save"); return; }
    take(j); setSaved(true);
  }

  return (
    <div className="rounded-xl border p-6 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div>
        <h2 className="font-semibold text-white">Approval limits</h2>
        <p className="text-sm mt-1" style={muted}>For supplier invoices and payment runs. People who can pay alone approve anything, including what they typed in or made themselves. Everyone else approves up to their own limit, never their own work; over it, their OK waits for someone whose limit covers it. No limit set means they can&apos;t approve.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs" style={muted}><th className="py-1 pr-3 font-medium">Person</th><th className="py-1 pr-3 font-medium">Can pay alone</th><th className="py-1 pr-3 font-medium">Approval limit (£)</th></tr></thead>
          <tbody>
            {d.people.map(p => (
              <tr key={p.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="py-2 pr-3 text-white">{p.name}<span className="text-xs" style={muted}>{p.admin ? " · admin" : p.viewOnly ? " · Finance, view only" : " · Finance"}</span></td>
                <td className="py-2 pr-3"><input type="checkbox" aria-label={`${p.name} can pay alone`} checked={alone.has(p.id)} disabled={p.viewOnly} onChange={e => setAlone(s => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} /></td>
                <td className="py-2 pr-3">{alone.has(p.id)
                  ? <span className="text-xs" style={muted}>No limit</span>
                  : p.viewOnly ? <span className="text-xs" style={muted}>View only: can&apos;t approve</span>
                  : <input className={inp} style={inpStyle} inputMode="decimal" aria-label={`${p.name}'s approval limit`} placeholder="not set" value={limits[p.id] ?? ""} onChange={e => setLimits(l => ({ ...l, [p.id]: e.target.value }))} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm" style={muted}>
        Budget owners (PMs and show teams) with no limit of their own can say &ldquo;we got this&rdquo; on their own invoices up to £
        <input className={inp} style={inpStyle} inputMode="decimal" aria-label="Budget-owner limit" value={owner} onChange={e => setOwner(e.target.value)} />
      </label>
      {!d.listSet && <p className="text-xs" style={{ color: "#fbbf24" }}>Not saved yet: until it is, every admin can pay alone.</p>}
      <div className="flex items-center gap-3">
        <button type="button" disabled={busy} onClick={save} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
        {saved && <span className="text-xs" style={{ color: "#6ee7b7" }} role="status">Saved. The other admins have been told.</span>}
      </div>
      {!!d.history.length && (
        <div className="text-xs space-y-0.5" style={muted}>
          <div className="font-medium">Changes</div>
          {d.history.map((h, i) => <div key={i}>{new Date(h.at).toLocaleDateString("en-GB")} · {h.by}: {h.what}</div>)}
        </div>
      )}
    </div>
  );
}
