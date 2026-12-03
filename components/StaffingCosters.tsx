"use client";
// The staffing costers on a production's Crew tab (3 Dec 2026): each with its status and total,
// and making a new one (PSG's usual departments and positions, empty, or a copy of another).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { COSTER_STATUS, type CosterStatus } from "@/lib/staffingCoster";

type Row = { id: number; name: string; status: CosterStatus; total: number; days: number; people: number; decidedAt: string | null; decidedBy: string | null; sentAt: string | null; createdBy: string | null };
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const muted = { color: "var(--psg-muted)" };
const field: React.CSSProperties = { backgroundColor: "var(--psg-dark-bg)", border: "1px solid var(--psg-card-border)", color: "#fff", borderRadius: 4, padding: "6px 8px", fontSize: 13 };
const TONE: Record<CosterStatus, React.CSSProperties> = {
  draft: { background: "rgba(255,255,255,0.08)", color: "#fff" }, sent: { background: "rgba(245,158,11,0.18)", color: "#fcd34d" },
  changes: { background: "rgba(239,68,68,0.18)", color: "#fca5a5" }, signed_off: { background: "rgba(34,197,94,0.18)", color: "#86efac" },
};

export default function StaffingCosters({ productionId, startDate }: { productionId: number; startDate: string | null }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [making, setMaking] = useState<{ name: string; from: string; start: string; count: string } | null>(null);
  // The standard setup new costers start from: PSG's original, or one saved from a coster
  const [setup, setSetup] = useState<{ original: boolean; savedBy: string | null; savedAt: string | null; from: string | null; canSave: boolean } | null>(null);
  const loadSetup = useCallback(async () => { const r = await fetch("/api/coster-setup"); if (r.ok) setSetup(await r.json()); }, []);
  const load = useCallback(async () => { const r = await fetch(`/api/productions/${productionId}/costers`); if (r.ok) setRows((await r.json()).costers); else setRows([]); }, [productionId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list when the tab opens
  useEffect(() => { load(); }, [load]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the standard setup when the form opens
  useEffect(() => { if (making && !setup) loadSetup(); }, [making, setup, loadSetup]);
  async function resetSetup() {
    if (!(await confirmDialog("Go back to PSG's original standard setup (Carpenters, Lighting, Sound and Video with the usual rates)? Costers already made don't change.", { confirmLabel: "Go back to the original" }))) return;
    const r = await fetch("/api/coster-setup", { method: "DELETE" });
    if (r.ok) setSetup({ ...(await r.json()), canSave: true }); else await alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work");
  }

  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (!making) return;
    const body = making.from.startsWith("copy:") ? { name: making.name, copyOf: Number(making.from.slice(5)) } : { name: making.name, from: making.from, start: making.start || undefined, count: Number(making.count) || 8 };
    const r = await fetch(`/api/productions/${productionId}/costers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return; }
    router.push(`/productions/${productionId}/costers/${j.id}`);
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div><h3 className="text-base font-semibold text-white">Staffing costers</h3><p className="text-xs" style={muted}>Cost the crew day by day, get it signed off, then book people.</p></div>
        {!making && <button type="button" onClick={() => setMaking({ name: rows?.length ? `Option ${rows.length + 1}` : "Staffing", from: "template", start: startDate?.slice(0, 10) ?? "", count: "8" })} className="text-white px-4 py-2 rounded text-sm font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>+ New coster</button>}
      </div>
      {making && (
        <form onSubmit={make} className="flex flex-wrap gap-2 items-end">
          <div><label className="text-xs block" style={muted} htmlFor="sc-name">Name</label><input id="sc-name" autoFocus style={field} maxLength={80} value={making.name} onChange={e => setMaking({ ...making, name: e.target.value })} placeholder="e.g. Get-in, Week 1" /></div>
          <div><label className="text-xs block" style={muted} htmlFor="sc-from">Start from</label>
            <select id="sc-from" style={field} value={making.from} onChange={e => setMaking({ ...making, from: e.target.value })}>
              <option value="template">The standard setup</option><option value="blank">An empty coster</option>
              {rows?.map(r => <option key={r.id} value={`copy:${r.id}`}>A copy of {r.name}</option>)}
            </select></div>
          {!making.from.startsWith("copy:") && <>
            <div><label className="text-xs block" style={muted} htmlFor="sc-start">First day</label><input id="sc-start" type="date" style={field} value={making.start} onChange={e => setMaking({ ...making, start: e.target.value })} /></div>
            <div><label className="text-xs block" style={muted} htmlFor="sc-count">Days</label><input id="sc-count" type="number" min={1} max={31} style={{ ...field, width: 70 }} value={making.count} onChange={e => setMaking({ ...making, count: e.target.value })} /></div>
          </>}
          <button type="submit" className="text-white px-4 py-2 rounded text-sm font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>Make it</button>
          <button type="button" className="px-4 py-2 rounded text-sm" style={{ border: "1px solid var(--psg-card-border)", color: "#fff" }} onClick={() => setMaking(null)}>Cancel</button>
          {making.from === "template" && setup && (
            <p className="text-xs w-full" style={muted}>
              {setup.original
                ? "The standard setup is PSG's original: Carpenters, Lighting, Sound and Video with the usual rates. To change it, open a coster laid out how you want and click Save as the standard setup."
                : `The standard setup was saved${setup.savedBy ? ` by ${setup.savedBy}` : ""}${setup.savedAt ? ` on ${new Date(setup.savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}${setup.from ? `, from ${setup.from}` : ""}.`}
              {!setup.original && setup.canSave && <> <button type="button" onClick={resetSetup} className="underline">Go back to PSG&apos;s original</button></>}
            </p>
          )}
        </form>
      )}
      {rows === null ? <p className="text-sm" style={muted}>Loading…</p> : rows.length === 0 ? <p className="text-sm" style={muted}>No staffing costers yet.</p> : (
        <ul className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
          {rows.map(r => (
            <li key={r.id} className="py-2 flex flex-wrap items-center gap-3 justify-between" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="min-w-0">
                <Link href={`/productions/${productionId}/costers/${r.id}`} className="font-medium text-white hover:underline">{r.name}</Link>
                <div className="text-xs" style={muted}>{r.people} position{r.people === 1 ? "" : "s"} · {r.days} days{r.status === "signed_off" && r.decidedBy ? ` · signed off by ${r.decidedBy}` : ""}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold px-2 py-0.5 rounded" style={TONE[r.status]}>{COSTER_STATUS[r.status]}</span>
                <span className="text-sm font-semibold text-white">{money(r.total)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
