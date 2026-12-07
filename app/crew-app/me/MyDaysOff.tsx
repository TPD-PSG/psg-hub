"use client";

// Crew app (stage 3d, 7 Dec 2026; called "Not available" from stage 5e): Me › Not available. What's still to come, and a form to add
// some. If they're already booked or pencilled on any of those days, they're told, and so is the PM.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "../CrewAppShell";

type Block = { id: number; startDate: string; endDate: string; reason: string | null; canRemove: boolean };
type Clash = { job: string; pickId: number; days: string[] };

const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };
const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "#3f434a" };

export default function MyDaysOff() {
  const [list, setList] = useState<Block[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [clashes, setClashes] = useState<Clash[]>([]);
  const [f, setF] = useState({ startDate: "", endDate: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/crew-app/me/days-off").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setList(j.daysOff); else setErr(j.error ?? "Couldn't load your days off"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  useEffect(load, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setClashes([]); setBusy(true);
    try {
      const r = await fetch("/api/crew-app/me/days-off", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, endDate: f.endDate || f.startDate }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save. Try again.");
      else { setList(j.daysOff); setClashes(j.clashes ?? []); setF({ startDate: "", endDate: "", reason: "" }); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function remove(b: Block) {
    setErr(null);
    const r = await fetch(`/api/crew-app/me/days-off?id=${b.id}`, { method: "DELETE" }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (r?.ok) setList(j.daysOff); else setErr(j?.error ?? "Couldn't remove them. Try again.");
  }

  return (
    <section aria-label="Not available" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>Not available</p>
      {!list ? <p style={{ margin: 0, ...crewUi.muted }}>{err ?? "Loading…"}</p> : (
        <>
          {list.length === 0 ? <p style={{ margin: 0, ...crewUi.muted }}>None coming up. Add any days you can&apos;t work, so we don&apos;t offer them to you.</p> : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              {list.map(b => (
                <li key={b.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span><span style={{ fontWeight: 600 }}>{b.startDate === b.endDate ? day(b.startDate) : `${day(b.startDate)} to ${day(b.endDate)}`}</span>{b.reason ? <span style={crewUi.muted}> · {b.reason}</span> : null}</span>
                  {b.canRemove ? <button onClick={() => remove(b)} style={{ minHeight: 36, background: "none", border: "none", color: "#b91c1c", fontWeight: 600, padding: 0, cursor: "pointer" }}>Remove</button> : <span style={{ fontSize: 13, ...crewUi.muted }}>added by the office</span>}
                </li>
              ))}
            </ul>
          )}
          {clashes.length > 0 && (
            <div role="status" style={{ background: "#fef3c7", color: "#78350f", borderRadius: 8, padding: 10, fontSize: 14 }}>
              You&apos;re already on {clashes.length === 1 ? "a job" : "jobs"} on some of those days, so we&apos;ve told the PM:
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{clashes.map(c => <li key={c.pickId}><Link href={`/crew-app/shift/${c.pickId}`} style={{ color: "#78350f", fontWeight: 600 }}>{c.job}</Link> ({c.days.map(day).join(", ")})</li>)}</ul>
              If you can&apos;t do it, say so on the job.
            </div>
          )}
          <form onSubmit={add} style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-label="Add days you can't work">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={lbl}>From<input type="date" value={f.startDate} onChange={e => setF(x => ({ ...x, startDate: e.target.value }))} style={input} required /></label>
              <label style={lbl}>To (if more than a day)<input type="date" value={f.endDate} min={f.startDate || undefined} onChange={e => setF(x => ({ ...x, endDate: e.target.value }))} style={input} /></label>
            </div>
            <label style={lbl}>Why (optional)<input value={f.reason} onChange={e => setF(x => ({ ...x, reason: e.target.value }))} maxLength={120} style={input} /></label>
            {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
            <button disabled={busy} style={{ minHeight: 48, borderRadius: 8, border: `2px solid ${crewUi.navy}`, background: "#fff", color: crewUi.navy, fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "Saving…" : "Add these days"}</button>
          </form>
        </>
      )}
    </section>
  );
}
