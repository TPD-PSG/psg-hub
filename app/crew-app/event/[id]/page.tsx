"use client";

// Events stage 3.2 (19 Dec 2026, mock-up "Phone run sheet"): an event on a crew phone. The run sheet for each day
// it's been sent for (today first, with what's on now and next), radio channels, site contacts to call, and their
// own shift. The last copy is kept on the phone, so it still opens with no signal.
import { use, useCallback, useEffect, useState } from "react";
import ReportIssue from "./ReportIssue";
import Link from "next/link";
import { crewUi } from "../../CrewAppShell";
import { londonToday } from "@/lib/today";
import { nowAndNext } from "@/lib/eventOnDayCore";

type Row = { time: string; what: string; where: string; who: string; notes: string };
type Ev = {
  id: number; name: string; where: string | null; first: string | null; last: string | null; endsOn: string | null;
  days: { day: string; label: string; phase: string; rows: Row[]; notes: string | null; sentAt: string }[];
  channels: { ch: number; label: string }[];
  siteContacts: { name: string; role: string | null; company: string | null; phone: string | null; radio: number | null }[];
  shifts: { id: number; role: string; days: string[]; cancelled: boolean }[];
  myIssues?: { id: number; time: string; text: string; status: "open" | "action" | "done"; action: string | null }[];
};
const ISSUE = { open: ["Open", "#fee2e2", "#7f1d1d"], action: ["Being dealt with", "#fef3c7", "#78350f"], done: ["Done", "#dcfce7", "#14532d"] } as const;
const nowHm = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });
const stamp = (s: string) => new Date(s).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export default function CrewEvent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const key = `psg-crew-event-${id}`;
  const [d, setD] = useState<Ev | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [hm, setHm] = useState(nowHm);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    const show = (x: Ev) => { setD(x); setDay(cur => cur ?? (x.days.find(v => v.day >= londonToday()) ?? x.days[x.days.length - 1])?.day ?? null); };
    queueMicrotask(() => { try { const raw = localStorage.getItem(key); if (raw) { const c = JSON.parse(raw) as { data: Ev; savedAt: string }; show(c.data); setSavedAt(c.savedAt); } } catch { /* nothing saved */ } });
    fetch(`/api/crew-app/events/${id}`).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) { show(j); const at = new Date().toISOString(); setSavedAt(at); setOffline(false); try { localStorage.setItem(key, JSON.stringify({ data: j, savedAt: at })); } catch { /* storage full */ } }
      else { setErr(j.error ?? "Couldn't load the event"); if (r.status === 404) try { localStorage.removeItem(key); } catch { /* */ } }
    }).catch(() => setOffline(true));
    const t = setInterval(() => setHm(nowHm()), 30000);
    return () => clearInterval(t);
  }, [id, key, tick]);

  if (!d) return err ? <div role="alert" style={{ ...crewUi.card, color: "#b91c1c" }}>{err}</div> : offline ? <div role="alert" style={crewUi.card}>No signal, and this event isn&apos;t saved on this phone yet. Open it once with signal.</div> : <p style={crewUi.muted}>Loading…</p>;
  const sh = d.days.find(x => x.day === day) ?? null;
  const isToday = sh?.day === londonToday();
  const nn = sh && isToday ? nowAndNext(sh.rows.map((r, i) => ({ id: String(i), ...r })), hm) : { now: null, next: null };
  const radio = (n: number | null) => (n ? d.channels.find(c => c.ch === n) : null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Link href="/crew-app" style={{ color: crewUi.navy, fontWeight: 600 }}>← Shifts</Link>
      <div>
        <h1 style={{ fontSize: 22, margin: 0 }}>{d.name}</h1>
        {d.where && <p style={{ margin: "2px 0 0", ...crewUi.muted }}>{d.where}</p>}
      </div>
      <p role="status" style={{ margin: 0, fontSize: 13, color: offline ? "#92400e" : "#5f626a" }}>{offline ? `No signal: showing what was saved ${savedAt ? stamp(savedAt) : ""}.` : "Saved on this phone, so it opens with no signal."}</p>
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}

      {d.days.length > 1 && (
        <div role="tablist" aria-label="Days" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
          {d.days.map(x => <button key={x.day} role="tab" aria-selected={x.day === day} onClick={() => setDay(x.day)} style={{ flex: "0 0 auto", minHeight: 40, padding: "0 12px", borderRadius: 999, border: `1px solid ${x.day === day ? crewUi.navy : "#c9cdd4"}`, background: x.day === day ? crewUi.navy : "#fff", color: x.day === day ? "#fff" : "#1a1d21", fontWeight: 600, fontSize: 14 }}>{x.label.replace(/ \d{4}$/, "")}</button>)}
        </div>
      )}

      {sh && (
        <section aria-label="Run sheet" style={{ ...crewUi.card, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #dfe2e7" }}>
            <p style={crewUi.label}>{`Run sheet · ${sh.phase}`}</p>
            <p style={{ margin: 0, fontWeight: 700 }}>{sh.label}</p>
            <p style={{ margin: "2px 0 0", fontSize: 12, ...crewUi.muted }}>Sent {stamp(sh.sentAt)}</p>
          </div>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {sh.rows.map((r, i) => {
              const now = nn.now?.time === r.time && nn.now.what === r.what, next = nn.next?.time === r.time && nn.next.what === r.what;
              return (
                <li key={i} style={{ display: "flex", gap: 12, padding: "10px 16px", borderTop: i ? "1px solid #eef0f3" : undefined, background: now ? "#dcfce7" : next ? "#eff6ff" : undefined }}>
                  <strong style={{ width: 48, flex: "0 0 auto", fontSize: 16 }}>{r.time}</strong>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, fontWeight: 600 }}>{r.what}{now && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: "#14532d" }}>NOW</span>}{next && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: "#1e3a8a" }}>NEXT</span>}</p>
                    <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>{[r.where, r.who].filter(Boolean).join(" · ")}</p>
                    {r.notes && <p style={{ margin: "2px 0 0", fontSize: 13 }}>{r.notes}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
          {sh.notes && <p style={{ margin: 0, padding: "10px 16px", borderTop: "1px solid #dfe2e7", fontSize: 14, whiteSpace: "pre-wrap" }}>{sh.notes}</p>}
        </section>
      )}

      <ReportIssue eventId={d.id} onSent={reload} />
      {(d.myIssues?.length ?? 0) > 0 && (
        <section aria-label="Issues you reported" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={crewUi.label}>Issues you reported</p>
          {d.myIssues!.slice(0, 8).map(i => (
            <div key={i.id} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div style={{ minWidth: 0 }}><p style={{ margin: 0, fontWeight: 600 }}>{`${i.time} ${i.text}`}</p>{i.action && <p style={{ margin: 0, fontSize: 13, ...crewUi.muted }}>{i.action}</p>}</div>
              <span style={{ background: ISSUE[i.status][1], color: ISSUE[i.status][2], fontSize: 12, fontWeight: 700, padding: "4px 8px", borderRadius: 999, whiteSpace: "nowrap", alignSelf: "flex-start" }}>{ISSUE[i.status][0]}</span>
            </div>
          ))}
        </section>
      )}

      {d.channels.length > 0 && (
        <section aria-label="Radio channels" style={crewUi.card}>
          <p style={crewUi.label}>Radio</p>
          {d.channels.map(c => <p key={c.ch} style={{ margin: "4px 0 0" }}><strong>{`Ch ${c.ch}`}</strong> {c.label}</p>)}
        </section>
      )}

      {d.siteContacts.length > 0 && (
        <section aria-label="Site contacts" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={crewUi.label}>Site contacts</p>
          {d.siteContacts.map((c, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontWeight: 700 }}>{c.role || c.company || c.name}</p>
                <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>{[c.role || c.company ? c.name : null, radio(c.radio) ? `Ch ${c.radio}` : null].filter(Boolean).join(" · ")}</p>
              </div>
              {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} style={{ flex: "0 0 auto", minHeight: 44, padding: "0 14px", display: "inline-flex", alignItems: "center", borderRadius: 8, background: crewUi.navy, color: "#fff", fontWeight: 700, textDecoration: "none" }}>Call</a>}
            </div>
          ))}
        </section>
      )}

      {d.shifts.length > 0 && (
        <section aria-label="Your shift" style={crewUi.card}>
          <p style={crewUi.label}>Your shift</p>
          {d.shifts.map(s => (
            <div key={s.id} style={{ marginTop: 4 }}>
              <p style={{ margin: 0, fontWeight: 700 }}>{s.role}{s.cancelled ? " (cancelled)" : ""}</p>
              {s.days.slice(0, 6).map(x => <p key={x} style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>{x}</p>)}
              <Link href={`/crew-app/shift/${s.id}`} style={{ color: crewUi.navy, fontWeight: 600, fontSize: 15 }}>Calls, clock in, who to report to →</Link>
            </div>
          ))}
        </section>
      )}
      {d.endsOn && <p style={{ margin: 0, fontSize: 12, ...crewUi.muted }}>On your phone until {new Date(`${d.endsOn}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}.</p>}
    </div>
  );
}
