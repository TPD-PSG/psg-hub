"use client";

// Availability checks (8 Dec 2026, Toby): what someone sees from an "Are you free?" link. The role,
// the job and its days with times; they tick the days they can do (All / None) and add a note.
// Nothing's booked by answering. Made for a phone, no login, no rates.
import { useState } from "react";

export type AvailView = {
  name: string; canAnswer: boolean; message: string | null; answered: string | null; note: string | null;
  job: { role: string; name: string; where: string | null; company: string; days: { id: string; line: string; free: boolean | null }[] };
};

const page: React.CSSProperties = { minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "24px max(16px, env(safe-area-inset-left, 0px))" };
const cardS: React.CSSProperties = { background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, maxWidth: 480, margin: "0 auto", overflow: "hidden" };
const label: React.CSSProperties = { fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5f626a", margin: "0 0 4px" };
const small: React.CSSProperties = { border: "1px solid #c9cdd4", background: "#fff", borderRadius: 6, padding: "4px 10px", fontSize: 13, cursor: "pointer", color: "#1a1d21" };

export default function AvailabilityView({ token, initial }: { token: string; initial: AvailView | null }) {
  const [v, setV] = useState(initial);
  const [free, setFree] = useState<Set<string>>(() => new Set(initial?.job.days.filter(d => d.free).map(d => d.id) ?? []));
  const [note, setNote] = useState(initial?.note ?? "");
  const [editing, setEditing] = useState(!initial?.answered);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!v) return (
    <main style={{ ...page, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ ...cardS, padding: 20, textAlign: "center" }}><h1 style={{ fontSize: 20, margin: 0 }}>This link isn&apos;t working</h1>
        <p style={{ color: "#5f626a" }}>The question may have been withdrawn. If you were expecting one, get in touch with whoever asked you.</p></div>
    </main>
  );

  const toggle = (id: string) => setFree(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function send() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew-availability/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ freeDayIds: [...free], note }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setV(j); setEditing(false); } else setErr(j.error ?? "That didn't send. Try again.");
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  const j = v.job;
  const btn: React.CSSProperties = { minHeight: 48, borderRadius: 8, border: "none", background: "#0d1266", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" };
  return (
    <main style={page}>
      <div style={cardS}>
        <header style={{ borderBottom: "6px solid #0d1266", padding: "16px 20px", display: "flex", alignItems: "center", minHeight: 56 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed logo on a no-login page */}
          <img src="/psg-logo.png" alt="Production Solutions Group" style={{ maxHeight: 52, maxWidth: "70%", objectFit: "contain" }} />
        </header>
        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <h1 style={{ fontSize: 24, lineHeight: 1.2, margin: 0 }}>Hi {v.name}, are you free?</h1>
          {v.message ? <div role="status" style={{ background: "#eef0f3", padding: "12px 14px", borderRadius: 8, fontWeight: 600 }}>{v.message}</div>
            : v.answered && !editing ? <div role="status" style={{ background: "#dcfce7", color: "#14532d", padding: "12px 14px", borderRadius: 8, fontWeight: 600 }}>Thanks, we&apos;ve got it: {v.answered.charAt(0).toLowerCase() + v.answered.slice(1)}. Nothing&apos;s booked yet; we&apos;ll be in touch.</div>
            : <p style={{ margin: 0, color: "#3f434a" }}>Tick the days you can do. Nothing&apos;s booked yet.</p>}
          <div>
            <p style={label}>The job</p>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{j.role}</p>
            <p style={{ margin: 0, color: "#3f434a" }}>{j.name}</p>
          </div>
          {j.where && <div><p style={label}>Where</p><p style={{ margin: 0 }}>{j.where}</p></div>}
          <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
            <legend style={{ ...label, padding: 0 }}>The days</legend>
            {v.canAnswer && editing && j.days.length > 1 && (
              <div style={{ display: "flex", gap: 8, margin: "4px 0 8px" }}>
                <button type="button" style={small} onClick={() => setFree(new Set(j.days.map(d => d.id)))}>All</button>
                <button type="button" style={small} onClick={() => setFree(new Set())}>None</button>
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {j.days.map(d => (
                <label key={d.id} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, padding: "6px 10px", border: "1px solid #dfe2e7", borderRadius: 8, background: free.has(d.id) ? "#eef7f0" : "#fff", cursor: v.canAnswer && editing ? "pointer" : "default" }}>
                  <input type="checkbox" checked={free.has(d.id)} disabled={!v.canAnswer || !editing || busy} onChange={() => toggle(d.id)} style={{ width: 20, height: 20 }} />
                  <span>{d.line}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {v.canAnswer && editing && (
            <>
              <label style={{ fontSize: 14 }}>Anything to tell us? (optional)
                <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={3} style={{ width: "100%", boxSizing: "border-box", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit" }} />
              </label>
              <button disabled={busy} onClick={send} style={btn}>{busy ? "Sending…" : free.size ? `Send: free ${free.size === j.days.length ? (j.days.length === 1 ? "that day" : "all days") : `${free.size} of ${j.days.length} days`}` : "Send: I can't do any"}</button>
            </>
          )}
          {v.note && !editing && <p style={{ margin: 0, color: "#5f626a", fontSize: 14 }}>Your note: {v.note}</p>}
          {v.canAnswer && !editing && <button type="button" onClick={() => setEditing(true)} style={{ ...btn, background: "#eef0f3", color: "#1a1d21" }}>Change my answer</button>}
          {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
          <p style={{ margin: 0, color: "#5f626a", fontSize: 12 }}>{j.company}. This link is just for you.</p>
        </div>
      </div>
    </main>
  );
}
