"use client";

// Crew app (stage 3a, 7 Dec 2026): Shifts, the crew app's home. Their crew bookings still to come,
// soonest first: anything waiting for an answer at the top with Accept (or "I can hold the dates")
// and "I can't do it"; then the rest. Each opens its job page in the app (3b). No rates or costs.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "./CrewAppShell";
import CheckTimes from "./CheckTimes";
import WorkshopJobs from "./WorkshopJobs";
import HsPacksToSign from "./HsPacksToSign";
import MyEvents from "./MyEvents";

type Shift = {
  id: number; token: string; status: string; statusLabel: string; answer: string | null; job: string; role: string; chief: boolean;
  first: string | null; last: string | null; days: string[]; where: string | null; cancelled: boolean; canAnswer: boolean; message: string;
};
type Offer = { link: string; status: string; role: string; date: string; callTime: string | null; for: string | null };
type Data = { name: string; type: string; shifts: Shift[]; offers: Offer[] };

const when = (a: string | null, b: string | null) => {
  const f = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return !a ? "Dates to follow" : !b || a === b ? f(a) : `${f(a)} to ${f(b)}`;
};
const TONE: Record<string, React.CSSProperties> = {
  pencil: { background: "#fef3c7", color: "#78350f" }, confirmed: { background: "#dcfce7", color: "#14532d" },
  sheet_sent: { background: "#dbeafe", color: "#1e3a8a" }, times_confirmed: { background: "#d1fae5", color: "#064e3b" },
};

export default function Shifts() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [saying, setSaying] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(() => {
    fetch("/api/crew-app/shifts").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load your shifts"); }).catch(() => setErr("Couldn't reach the Hub. Check your connection."));
  }, []);
  useEffect(load, [load]);

  async function answer(s: Shift, a: "accepted" | "declined") {
    setBusy(s.id); setErr(null);
    try {
      const r = await fetch(`/api/crew-booking/${s.token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: a, note: a === "declined" ? note : "" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't send. Try again.");
      else { setSaying(null); setNote(""); load(); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(null); }
  }

  if (err && !d) return <div role="alert" style={{ ...crewUi.card, color: "#b91c1c" }}>{err}</div>;
  if (!d) return <p style={crewUi.muted}>Loading your shifts…</p>;
  const waiting = d.shifts.filter(s => s.canAnswer), rest = d.shifts.filter(s => !s.canAnswer);
  const btn = (bg: string, fg: string): React.CSSProperties => ({ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: bg, color: fg, fontSize: 16, fontWeight: 700, cursor: "pointer" });

  const card = (s: Shift) => (
    <li key={s.id} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10, opacity: s.cancelled ? 0.7 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{s.role}</p>
          <p style={{ margin: 0, color: "#3f434a" }}>{s.job}</p>
        </div>
        <span style={{ ...(s.cancelled ? { background: "#fee2e2", color: "#7f1d1d" } : TONE[s.status] ?? { background: "#eef0f3", color: "#3f434a" }), fontSize: 12, fontWeight: 700, padding: "4px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>{s.cancelled ? "Cancelled" : s.statusLabel}</span>
      </div>
      <p style={{ margin: 0, fontWeight: 600 }}>{when(s.first, s.last)}{s.where ? <span style={{ ...crewUi.muted, fontWeight: 400 }}> · {s.where}</span> : null}</p>
      {s.days.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: "#3f434a" }}>{s.days.slice(0, 6).map(x => <li key={x}>{x}</li>)}{s.days.length > 6 && <li>and {s.days.length - 6} more</li>}</ul>}
      <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>{s.message}</p>
      {s.canAnswer && saying !== s.id && (
        <div style={{ display: "flex", gap: 10 }}>
          <button disabled={busy === s.id} onClick={() => answer(s, "accepted")} style={btn("#15803d", "#fff")}>{s.status === "pencil" ? "I can hold the dates" : "Accept"}</button>
          <button disabled={busy === s.id} onClick={() => { setSaying(s.id); setNote(""); }} style={btn("#eef0f3", "#1a1d21")}>I can&apos;t do it</button>
        </div>
      )}
      {saying === s.id && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 14 }}>Anything to tell us? (optional)
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={3} style={{ width: "100%", boxSizing: "border-box", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit" }} />
          </label>
          <div style={{ display: "flex", gap: 10 }}>
            <button disabled={busy === s.id} onClick={() => answer(s, "declined")} style={btn("#b91c1c", "#fff")}>{busy === s.id ? "Sending…" : "Tell them I can't"}</button>
            <button disabled={busy === s.id} onClick={() => setSaying(null)} style={btn("#eef0f3", "#1a1d21")}>Back</button>
          </div>
        </div>
      )}
      <Link href={`/crew-app/shift/${s.id}`} style={{ color: crewUi.navy, fontWeight: 600, fontSize: 15 }}>Where, who to report to, info pack →</Link>
    </li>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h1 style={{ fontSize: 24, margin: 0 }}>Hi {d.name.split(/\s+/)[0]}</h1>
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
      <MyEvents />
      <CheckTimes />
      <HsPacksToSign />
      <WorkshopJobs />
      {waiting.length > 0 && (
        <section aria-label="Waiting for your answer" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={crewUi.label}>Waiting for your answer</p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>{waiting.map(card)}</ul>
        </section>
      )}
      <section aria-label="Your shifts" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p style={crewUi.label}>Your shifts</p>
        {rest.length === 0 ? <p style={{ ...crewUi.card, margin: 0, ...crewUi.muted }}>{waiting.length ? "Nothing else booked yet." : "Nothing booked yet. When we offer you work it'll show here, and you'll get a message."}</p>
          : <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>{rest.map(card)}</ul>}
      </section>
      {d.offers.length > 0 && (
        <section aria-label="Hire and show crew jobs" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={crewUi.label}>Hire and show crew jobs</p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>{d.offers.map(o => (
            <li key={o.link} style={crewUi.card}>
              <Link href={o.link} style={{ color: crewUi.navy, fontWeight: 700 }}>{o.role}{o.for ? ` · ${o.for}` : ""}</Link>
              <p style={{ margin: "4px 0 0", fontSize: 14, ...crewUi.muted }}>{when(o.date, null)}{o.callTime ? `, call ${o.callTime}` : ""} · {({ booked: "Booked", offered: "Waiting for your answer", available: "You said you can do it", unavailable: "You said you can't", released: "Not needed" } as Record<string, string>)[o.status] ?? o.status}</p>
            </li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
