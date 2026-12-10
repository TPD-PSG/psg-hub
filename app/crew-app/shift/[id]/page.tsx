"use client";

// Crew app (stage 3b, 7 Dec 2026): one shift's job page. Their days and calls, where (with a Maps
// link), who to report to with a Call button, the PM, their hotel, who else is on, what to wear,
// notes and the info pack. Accept / "I can't do it" while waiting; "I can't make it any more" once
// they've accepted (the place opens again and the PM is told). No rates or costs.
// Stage 5c: when there's a briefing, Clock in shows it first; they tick, type their name, and signing
// clocks them in. Every day.
import MyStays from "@/components/MyStays";
import type { MyStay } from "@/lib/crewStayCore";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "../../CrewAppShell";
import RateMyCrew from "./RateMyCrew";
import { londonToday } from "@/lib/today";

type Job = {
  id: number; token: string; status: string; statusLabel: string; answer: string | null; reply: string | null;
  past: boolean; cancelled: boolean; message: string; canAnswer: boolean; canWithdraw: boolean; hasPack: boolean;
  clock: Clock | null;
  job: {
    role: string; name: string; first: string | null; last: string | null; days: string[]; where: string | null;
    wear: string | null; notes: string | null; kit?: { all: string | null; days: string[] }; hotel: string | null; hotelNote: string | null; stays?: MyStay[];
    chief: { name: string; phone: string | null } | null; youAreChief: boolean; hasChief?: boolean;
    pm: { name: string; phone: string | null } | null; company: string; phone: string | null;
    others: { name: string; role: string }[];
  };
};

type Clock = { date: string; call: string | null; earliest: string | null; inTime: string | null; outTime: string | null; noLocation: boolean; canIn: boolean; canOut: boolean; wait: string | null; briefing?: string | null };

/** Where the phone is: a position, or "no location" if they say no or it takes too long. */
function where(): Promise<Record<string, unknown>> {
  return new Promise(resolve => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ noLocation: true });
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve({ noLocation: true }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
}

const f = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const when = (a: string | null, b: string | null) => (!a ? "Dates to follow" : !b || a === b ? f(a) : `${f(a)} to ${f(b)}`);
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const btn = (bg: string, fg: string, border = "none"): React.CSSProperties => ({ flex: 1, minHeight: 48, borderRadius: 8, border, background: bg, color: fg, fontSize: 16, fontWeight: 700, cursor: "pointer", textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 12px" });

export default function ShiftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [d, setD] = useState<Job | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState("");
  const [making, setMaking] = useState(false);
  const [brief, setBrief] = useState<{ agree: boolean; name: string } | null>(null);

  const load = useCallback(() => {
    fetch(`/api/crew-app/shifts/${id}`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load this shift"); })
      .catch(() => setErr("Couldn't reach the Hub. Check your connection."));
  }, [id]);
  useEffect(load, [load]);

  async function answer(a: "accepted" | "declined") {
    if (!d) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew-booking/${d.token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: a, note: a === "declined" ? note : "" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't send. Try again.");
      else { setSaying(false); setNote(""); load(); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function clockAct(action: "in" | "out") {
    if (!d) return;
    // A briefing to sign first: show it, and signing clocks them in
    if (action === "in" && d.clock?.briefing && !brief) { setErr(null); return setBrief({ agree: false, name: "" }); }
    setBusy(true); setErr(null);
    try {
      const signOff = action === "in" && brief ? brief : undefined;
      const r = await fetch("/api/crew-app/clock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pickId: d.id, action, signOff, ...(await where()) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "That didn't go through. Try again."); if (j.briefing && d.clock) setD({ ...d, clock: { ...d.clock, briefing: j.briefing } }); }
      else { setBrief(null); setD({ ...d, clock: j.clock }); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function pack() {
    if (!d) return;
    setMaking(true); setErr(null);
    try {
      const r = await fetch(`/api/crew-booking/${d.token}/pack`);
      const p = await r.json().catch(() => ({}));
      if (!r.ok) setErr(p.error ?? "Couldn't get the info pack. Try again.");
      else await (await import("@/lib/crewInfoPackPdf")).downloadInfoPack(p);
    } catch { setErr("Couldn't make the info pack. Try again."); }
    finally { setMaking(false); }
  }

  const back = <Link href="/crew-app" style={{ color: crewUi.navy, fontWeight: 600, fontSize: 15 }}>← Your shifts</Link>;
  if (err && !d) return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{back}<div role="alert" style={{ ...crewUi.card, color: "#b91c1c" }}>{err}</div></div>;
  if (!d) return <p style={crewUi.muted}>Loading the job…</p>;
  const j = d.job;
  const section = (label: string, body: React.ReactNode) => (
    <section aria-label={label} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 6 }}>
      <p style={crewUi.label}>{label}</p>
      {body}
    </section>
  );
  const person = (who: string, name: string, phone: string | null) => (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
      <span><span style={{ fontWeight: 700 }}>{name}</span> <span style={crewUi.muted}>· {who}</span></span>
      {phone ? <a href={tel(phone)} style={{ ...btn("#fff", crewUi.navy, `2px solid ${crewUi.navy}`), flex: "0 0 auto", minWidth: 96 }} aria-label={`Call ${name}`}>Call {phone}</a> : <span style={{ fontSize: 14, ...crewUi.muted }}>No number on file</span>}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {back}
      <div>
        <h1 style={{ fontSize: 24, margin: 0 }}>{j.role}</h1>
        <p style={{ margin: "2px 0 0", fontSize: 17, color: "#3f434a" }}>{j.name}</p>
        <p style={{ margin: "6px 0 0", fontWeight: 600 }}>{when(j.first, j.last)} <span style={{ ...crewUi.muted, fontWeight: 400 }}>· {d.cancelled ? "Cancelled" : d.statusLabel}</span></p>
      </div>
      <p style={{ ...crewUi.card, margin: 0, background: d.cancelled ? "#fee2e2" : "#eef2ff", borderColor: d.cancelled ? "#fecaca" : "#c7d2fe" }}>{d.message}</p>
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}

      {d.clock && (
        <section aria-label="Clock in" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 8, borderColor: d.clock.canOut ? "#86efac" : undefined }}>
          <p style={crewUi.label}>{d.clock.date === londonToday() ? "Today" : f(d.clock.date)}{d.clock.call ? ` · call ${d.clock.call}` : ""}</p>
          {d.clock.outTime ? <p style={{ margin: 0 }}>Clocked in at <strong>{d.clock.inTime}</strong> and out at <strong>{d.clock.outTime}</strong>. Your times have gone to the PM to confirm.</p>
            : d.clock.inTime ? <p style={{ margin: 0 }}>Clocked in at <strong>{d.clock.inTime}</strong>.</p>
            : d.clock.wait ? <p style={{ margin: 0, ...crewUi.muted }}>{d.clock.wait}.</p>
            : <p style={{ margin: 0 }}>Clock in when you arrive{d.clock.earliest ? ` (from ${d.clock.earliest})` : ""}. You&apos;re paid from your call.</p>}
          {d.clock.canIn && brief && d.clock.briefing && (
            <div aria-label="Briefing" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 8, border: "1px solid #c9cdd4" }}>
              <p style={{ margin: 0, fontWeight: 700 }}>Today&apos;s briefing</p>
              <p style={{ margin: 0, whiteSpace: "pre-wrap", maxHeight: 320, overflowY: "auto" }}>{d.clock.briefing}</p>
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}><input type="checkbox" checked={brief.agree} onChange={e => setBrief({ ...brief, agree: e.target.checked })} style={{ marginTop: 3 }} /><span>I&apos;ve read and understood today&apos;s briefing</span></label>
              <label style={{ display: "block", fontSize: 14 }}>Your name, to sign
                <input value={brief.name} onChange={e => setBrief({ ...brief, name: e.target.value })} maxLength={120} autoComplete="name" style={{ width: "100%", boxSizing: "border-box", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit" }} /></label>
            </div>
          )}
          {d.clock.canIn && <button disabled={busy || (!!brief && (!brief.agree || brief.name.trim().length < 2))} onClick={() => clockAct("in")} style={btn("#15803d", "#fff")}>{busy ? "Clocking in…" : brief ? "Sign and clock in" : "Clock in"}</button>}
          {d.clock.canIn && brief && <button disabled={busy} onClick={() => { setBrief(null); setErr(null); }} style={{ background: "none", border: "none", padding: 0, font: "inherit", textDecoration: "underline", ...crewUi.muted }}>Not now</button>}
          {d.clock.canOut && <button disabled={busy} onClick={() => clockAct("out")} style={btn(crewUi.navy, "#fff")}>{busy ? "Clocking out…" : "Clock out"}</button>}
          {(d.clock.canIn || d.clock.canOut) && <p style={{ margin: 0, fontSize: 13, ...crewUi.muted }}>We ask your phone where you are when you clock in and out. If you say no, you can still clock in; the PM will see it wasn&apos;t shared.</p>}
          {d.clock.noLocation && <p style={{ margin: 0, fontSize: 13, ...crewUi.muted }}>Your location wasn&apos;t shared.</p>}
        </section>
      )}

      {(d.canAnswer || d.canWithdraw) && !saying && (
        <div style={{ display: "flex", gap: 10 }}>
          {d.canAnswer && <button disabled={busy} onClick={() => answer("accepted")} style={btn("#15803d", "#fff")}>{d.status === "pencil" ? "I can hold the dates" : "Accept"}</button>}
          <button disabled={busy} onClick={() => { setSaying(true); setNote(""); }} style={btn("#eef0f3", "#1a1d21")}>{d.canWithdraw ? "I can't make it any more" : "I can't do it"}</button>
        </div>
      )}
      {saying && (
        <div style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 14 }}>{d.canWithdraw ? "Sorry to hear that. What's happened? (optional)" : "Anything to tell us? (optional)"}
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={3} style={{ width: "100%", boxSizing: "border-box", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit" }} />
          </label>
          <div style={{ display: "flex", gap: 10 }}>
            <button disabled={busy} onClick={() => answer("declined")} style={btn("#b91c1c", "#fff")}>{busy ? "Sending…" : "Tell them I can't"}</button>
            <button disabled={busy} onClick={() => setSaying(false)} style={btn("#eef0f3", "#1a1d21")}>Back</button>
          </div>
        </div>
      )}

      {section("Your days and calls", j.days.length ? <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>{j.days.map(x => <li key={x}>{x}</li>)}</ul> : <p style={{ margin: 0, ...crewUi.muted }}>Times to follow.</p>)}
      {j.where && section("Where", <>
        <p style={{ margin: 0 }}>{j.where}</p>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.where)}`} target="_blank" rel="noreferrer" style={{ color: crewUi.navy, fontWeight: 600 }}>Open in Maps →</a>
      </>)}
      {section("Who to report to", <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {j.youAreChief ? <p style={{ margin: 0 }}>You&apos;re the crew chief on this one.</p> : j.chief ? person("Crew chief", j.chief.name, j.chief.phone) : j.hasChief ? <p style={{ margin: 0, ...crewUi.muted }}>The crew chief will be confirmed.</p> : null}
        {j.pm && person("Production manager", j.pm.name, j.pm.phone)}
        {j.phone && person("Office", j.company, j.phone)}
      </div>)}
      {j.stays?.length ? section("Hotel", <MyStays stays={j.stays} muted={crewUi.muted} link={{ color: "inherit", textDecoration: "underline" }} />) : (j.hotel || j.hotelNote) && section("Hotel", <p style={{ margin: 0 }}>{j.hotel}{j.hotelNote ? <><br /><span style={crewUi.muted}>{j.hotelNote}</span></> : null}</p>)}
      {j.wear && section("What to wear", <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{j.wear}</p>)}
      {(j.kit?.all || (j.kit?.days.length ?? 0) > 0) && section("Kit to bring", <>
        {j.kit!.all && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{j.kit!.all}</p>}
        {j.kit!.days.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{j.kit!.days.map(x => <li key={x}>{x}</li>)}</ul>}
      </>)}
      {j.notes && section("Notes", <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{j.notes}</p>)}
      {j.others.length > 0 && section(`Who else is on (${j.others.length})`, <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
        {j.others.map((o, i) => <li key={i}><span style={{ fontWeight: 600 }}>{o.name}</span> <span style={crewUi.muted}>· {o.role}</span></li>)}
      </ul>)}
      {j.youAreChief && !d.cancelled && <RateMyCrew pickId={d.id} />}
      {d.hasPack && <button disabled={making} onClick={pack} style={btn("#fff", crewUi.navy, `2px solid ${crewUi.navy}`)}>{making ? "Making it…" : "Download the crew info pack (PDF)"}</button>}
      {d.hasPack && <Link href={`/crew-app/expenses?pick=${d.id}`} style={btn("#fff", crewUi.navy, `2px solid ${crewUi.navy}`)}>Add an expense</Link>}
    </div>
  );
}
