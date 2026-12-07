"use client";

// Crew app (stage 3d, 7 Dec 2026): Me › Tickets. Their tickets with when each runs out (amber within
// 60 days, red once it has), and a form to add one with a photo of the card.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "../CrewAppShell";

type Ticket = { id: number; kindLabel: string; title: string; number: string | null; expiresAt: string | null; state: string; hasCopy: boolean; canRemove: boolean };
type Data = { tickets: Ticket[]; kinds: { value: string; label: string }[] };

const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };
const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "#3f434a" };
const STATE: Record<string, { text: (d: string | null) => string; style: React.CSSProperties }> = {
  valid: { text: d => `Runs out ${day(d!)}`, style: { background: "#dcfce7", color: "#14532d" } },
  expiring: { text: d => `Runs out ${day(d!)}`, style: { background: "#fef3c7", color: "#78350f" } },
  expired: { text: d => `Ran out ${day(d!)}`, style: { background: "#fee2e2", color: "#7f1d1d" } },
  none: { text: () => "No expiry", style: { background: "#eef0f3", color: "#3f434a" } },
};

export default function MyTickets() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/crew-app/me/tickets").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load your tickets"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  useEffect(load, [load]);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const r = await fetch("/api/crew-app/me/tickets", { method: "POST", body: new FormData(e.currentTarget) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save. Try again.");
      else { setD(j); setAdding(false); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function remove(t: Ticket) {
    setErr(null);
    const r = await fetch(`/api/crew-app/me/tickets?id=${t.id}`, { method: "DELETE" }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (r?.ok) setD(j); else setErr(j?.error ?? "Couldn't remove it. Try again.");
  }

  return (
    <section aria-label="Your tickets" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>Your tickets</p>
      {!d ? <p style={{ margin: 0, ...crewUi.muted }}>{err ?? "Loading…"}</p> : (
        <>
          {d.tickets.length === 0 ? <p style={{ margin: 0, ...crewUi.muted }}>None yet. Add your IPAF, PASMA, first aid and so on, with a photo of each card.</p> : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {d.tickets.map(t => {
                const s = STATE[t.state] ?? STATE.none;
                return (
                  <li key={t.id} style={{ display: "flex", flexDirection: "column", gap: 2, borderBottom: "1px solid #eef0f3", paddingBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                      <span style={{ fontWeight: 700, minWidth: 0 }}>{t.title}</span>
                      <span style={{ ...s.style, fontSize: 12, fontWeight: 700, padding: "3px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>{s.text(t.expiresAt)}</span>
                    </div>
                    <span style={{ fontSize: 13, ...crewUi.muted }}>{[t.kindLabel, t.number, t.hasCopy ? "copy sent" : "no copy yet"].filter(Boolean).join(" · ")}</span>
                    {t.canRemove && <button onClick={() => remove(t)} style={{ alignSelf: "flex-start", minHeight: 36, background: "none", border: "none", color: "#b91c1c", fontWeight: 600, padding: 0, cursor: "pointer" }}>Remove</button>}
                  </li>
                );
              })}
            </ul>
          )}
          {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
          {adding ? (
            <form onSubmit={add} style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-label="Add a ticket">
              <label style={lbl}>Kind<select name="kind" style={input} defaultValue="">{[<option key="" value="" disabled>Choose…</option>, ...d.kinds.map(k => <option key={k.value} value={k.value}>{k.label}</option>)]}</select></label>
              <label style={lbl}>What it&apos;s called, as on the card<input name="title" style={input} maxLength={80} /></label>
              <label style={lbl}>Card number (optional)<input name="number" style={input} maxLength={60} /></label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={lbl}>Issued<input name="issuedAt" type="date" style={input} /></label>
                <label style={lbl}>Runs out<input name="expiresAt" type="date" style={input} /></label>
              </div>
              <label style={lbl}>Photo or PDF of the card<input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" style={{ fontSize: 15 }} /></label>
              <div style={{ display: "flex", gap: 10 }}>
                <button disabled={busy} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: "#15803d", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "Saving…" : "Add it"}</button>
                <button type="button" onClick={() => setAdding(false)} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: "#eef0f3", color: "#1a1d21", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>Cancel</button>
              </div>
            </form>
          ) : (
            <button onClick={() => { setAdding(true); setErr(null); }} style={{ minHeight: 48, borderRadius: 8, border: `2px solid ${crewUi.navy}`, background: "#fff", color: crewUi.navy, fontSize: 16, fontWeight: 700, cursor: "pointer" }}>Add a ticket</button>
          )}
        </>
      )}
    </section>
  );
}
