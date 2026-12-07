"use client";

// Crew app (stage 4b part 1, 7 Dec 2026): Check your times. Each day they've worked: the booked times
// with "Times are right", or "Query" to put what they actually worked and why (the PM is told). Days
// they've sent show as waiting for the PM, or confirmed.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "./CrewAppShell";

type W = { call: string; end: string; split: { call: string; end: string } | null };
type Day = { pickId: number; job: string; role: string; date: string; label: string; booked: W | null; worked: W | null; hours: number | null; state: string; note: string | null; changed: boolean };
type Data = { toCheck: Day[]; sent: Day[] };

const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const t = (w: W) => `${w.call}–${w.end}${w.split ? `, then ${w.split.call}–${w.split.end}` : ""}`;
const hrs = (h: number | null) => (h == null ? "" : `${Math.round(h * 100) / 100} hrs`);
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };
const btn = (bg: string, fg: string): React.CSSProperties => ({ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: bg, color: fg, fontSize: 16, fontWeight: 700, cursor: "pointer" });
const STATE: Record<string, { label: string; style: React.CSSProperties }> = {
  agreed: { label: "Sent: waiting for the PM", style: { background: "#dbeafe", color: "#1e3a8a" } },
  queried: { label: "Queried: waiting for the PM", style: { background: "#fef3c7", color: "#78350f" } },
  confirmed: { label: "Confirmed for pay", style: { background: "#dcfce7", color: "#14532d" } },
};

export default function CheckTimes({ showSent = false }: { showSent?: boolean }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState<{ key: string; call: string; end: string; splitCall: string; splitEnd: string; note: string } | null>(null);
  const load = useCallback(() => {
    fetch("/api/crew-app/times").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load your times"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  useEffect(load, [load]);

  const key = (x: Day) => `${x.pickId}:${x.date}`;
  async function send(x: Day, body: Record<string, unknown>) {
    setBusy(key(x)); setErr(null);
    try {
      const r = await fetch("/api/crew-app/times", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pickId: x.pickId, date: x.date, ...body }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't send. Try again.");
      else { setD(j); setQ(null); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(null); }
  }

  if (!d) return err ? <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p> : null;
  if (!d.toCheck.length && !(showSent && d.sent.length)) return null;
  return (
    <section aria-label="Check your times" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {d.toCheck.length > 0 && <p style={crewUi.label}>Check your times</p>}
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {d.toCheck.map(x => (
          <li key={key(x)} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 8 }}>
            <div>
              <p style={{ margin: 0, fontWeight: 700 }}>{x.job}</p>
              <p style={{ margin: 0, fontSize: 14, color: "#3f434a" }}>{day(x.date)}{x.label ? ` (${x.label})` : ""} · {x.role}</p>
              <p style={{ margin: "4px 0 0" }}>{x.booked ? <>Booked {t(x.booked)} <span style={crewUi.muted}>· {hrs(x.hours)}</span></> : <span style={crewUi.muted}>No booked times: put what you worked</span>}</p>
            </div>
            {q?.key === key(x) ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <label style={{ fontSize: 14 }}>Started<input type="time" value={q.call} onChange={e => setQ({ ...q, call: e.target.value })} style={input} /></label>
                  <label style={{ fontSize: 14 }}>Finished<input type="time" value={q.end} onChange={e => setQ({ ...q, end: e.target.value })} style={input} /></label>
                  <label style={{ fontSize: 14 }}>Back on (split, optional)<input type="time" value={q.splitCall} onChange={e => setQ({ ...q, splitCall: e.target.value })} style={input} /></label>
                  <label style={{ fontSize: 14 }}>Finished<input type="time" value={q.splitEnd} onChange={e => setQ({ ...q, splitEnd: e.target.value })} style={input} /></label>
                </div>
                <label style={{ fontSize: 14 }}>What was different?<input value={q.note} onChange={e => setQ({ ...q, note: e.target.value })} maxLength={300} style={input} placeholder="e.g. get-out ran over" /></label>
                <div style={{ display: "flex", gap: 10 }}>
                  <button disabled={busy === key(x)} onClick={() => send(x, { call: q.call, end: q.end, splitCall: q.splitCall || null, splitEnd: q.splitEnd || null, note: q.note })} style={btn(crewUi.navy, "#fff")}>{busy === key(x) ? "Sending…" : "Send to the PM"}</button>
                  <button onClick={() => setQ(null)} style={btn("#eef0f3", "#1a1d21")}>Back</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 10 }}>
                {x.booked && <button disabled={busy === key(x)} onClick={() => send(x, { ok: true })} style={btn("#15803d", "#fff")}>Times are right</button>}
                <button onClick={() => setQ({ key: key(x), call: x.booked?.call ?? "", end: x.booked?.end ?? "", splitCall: x.booked?.split?.call ?? "", splitEnd: x.booked?.split?.end ?? "", note: "" })} style={btn("#eef0f3", "#1a1d21")}>{x.booked ? "Query" : "Put my times"}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {showSent && d.sent.length > 0 && (
        <>
          <p style={crewUi.label}>Times sent</p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {d.sent.slice(0, 20).map(x => (
              <li key={key(x)} style={{ ...crewUi.card, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span><span style={{ fontWeight: 600 }}>{x.job}</span> <span style={{ fontSize: 14, ...crewUi.muted }}>· {day(x.date)} · {x.worked ? t(x.worked) : ""}</span></span>
                <span style={{ ...(STATE[x.state]?.style ?? {}), fontSize: 12, fontWeight: 700, padding: "3px 8px", borderRadius: 999 }}>{STATE[x.state]?.label ?? x.state}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
