"use client";

// Replacing TeamTrack, TWS stage part c (7 Dec 2026): TWS workshop offers and jobs in the crew app, in
// TWS colours (steel, timber and whitewash, never PSG navy). Offers are answered week by week; each
// opens its workshop job page.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

export const tws = { steel: "#2f3236", timber: "#c49a6c", timberInk: "#7a5530", wash: "#f5f2ec", line: "#ddd6ca", ink: "#24272b", muted: "#5b5f66" };
export type WorkshopJob = {
  id: number; company: "TWS"; role: string; youLead: boolean; notes: string | null;
  job: { number: string; title: string; show: string | null; workshop: string; slug: string | null };
  weeks: { monday: string; label: string; days: number; status: "offered" | "accepted" | "declined" }[];
  day: { start: string; end: string; lunchMinutes: number; location: string; hours: number };
  reportTo: { name: string; phone: string | null; role: string } | null;
  pay: { dayRate: number | null; weekRate: number | null };
  team: { name: string; role: string }[];
};
export const twsCard: React.CSSProperties = { background: "#fff", border: `1px solid ${tws.line}`, borderTop: `4px solid ${tws.steel}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 10 };
export const twsBadge: React.CSSProperties = { background: tws.steel, color: "#fff", fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", padding: "3px 8px", borderRadius: 999 };
const WEEK: Record<string, string> = { offered: "Waiting for you", accepted: "You're on", declined: "You can't" };

export function useWorkshopJobs() {
  const [jobs, setJobs] = useState<WorkshopJob[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    fetch("/api/crew-app/workshop").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setJobs(j.jobs); else setErr(j.error ?? "Couldn't load your workshop work"); }).catch(() => setErr("Couldn't reach the Hub. Check your connection."));
  }, []);
  useEffect(load, [load]);
  return { jobs, setJobs, err, setErr };
}

export default function WorkshopJobs() {
  const { jobs, setJobs, err, setErr } = useWorkshopJobs();
  const [pick, setPick] = useState<Record<string, "accept" | "decline">>({});
  const [busy, setBusy] = useState<number | null>(null);
  if (!jobs?.length) return err ? <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p> : null;

  async function send(j: WorkshopJob) {
    const weeks = Object.fromEntries(j.weeks.filter(w => w.status === "offered" && pick[`${j.id}:${w.monday}`]).map(w => [w.monday, pick[`${j.id}:${w.monday}`]]));
    if (!Object.keys(weeks).length) return setErr("Choose yes or no for at least one week");
    setBusy(j.id); setErr(null);
    try {
      const r = await fetch(`/api/crew-app/workshop/${j.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weeks }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) setErr(x.error ?? "That didn't send. Try again.");
      else setJobs(x.jobs);
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(null); }
  }
  const choice = (on: boolean, yes: boolean): React.CSSProperties => ({ flex: 1, minHeight: 44, borderRadius: 8, border: `2px solid ${on ? (yes ? "#15803d" : "#b91c1c") : tws.line}`, background: on ? (yes ? "#15803d" : "#b91c1c") : "#fff", color: on ? "#fff" : tws.ink, fontWeight: 700, fontSize: 15, cursor: "pointer" });

  return (
    <section aria-label="Workshop (TWS)" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: tws.timberInk, margin: "0 0 4px", fontWeight: 700 }}>Workshop (TWS)</p>
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>{jobs.map(j => {
        const waiting = j.weeks.filter(w => w.status === "offered");
        return (
          <li key={j.id} style={twsCard}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: tws.ink }}>{j.role}{j.youLead ? " (build lead)" : ""}</p>
                <p style={{ margin: 0, color: tws.muted }}>{j.job.show ? `${j.job.show} · ` : ""}{j.job.title} · {j.job.workshop}</p>
              </div>
              <span style={twsBadge}>TWS</span>
            </div>
            {waiting.length > 0 && <p style={{ margin: 0, fontSize: 14, color: tws.muted }}>You can take each week separately. {j.day.start} to {j.day.end}, Monday to Friday; bank holidays are off.</p>}
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>{j.weeks.map(w => {
              const k = `${j.id}:${w.monday}`;
              return (
                <li key={w.monday} style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 8, borderTop: `1px solid ${tws.line}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><strong>{w.label} · {w.days} day{w.days === 1 ? "" : "s"}</strong><span style={{ fontSize: 13, color: w.status === "declined" ? "#b91c1c" : w.status === "accepted" ? "#15803d" : tws.timberInk, fontWeight: 600 }}>{WEEK[w.status]}</span></div>
                  {w.status === "offered" && (
                    <div style={{ display: "flex", gap: 8 }} role="group" aria-label={`${w.label}: can you do it?`}>
                      <button type="button" aria-pressed={pick[k] === "accept"} onClick={() => setPick(p => ({ ...p, [k]: "accept" }))} style={choice(pick[k] === "accept", true)}>I can</button>
                      <button type="button" aria-pressed={pick[k] === "decline"} onClick={() => setPick(p => ({ ...p, [k]: "decline" }))} style={choice(pick[k] === "decline", false)}>I can&apos;t</button>
                    </div>
                  )}
                </li>
              );
            })}</ul>
            {waiting.length > 0 && <button type="button" disabled={busy === j.id} onClick={() => send(j)} style={{ minHeight: 48, borderRadius: 8, border: "none", background: tws.steel, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy === j.id ? "Sending…" : "Send my answer"}</button>}
            <Link href={`/crew-app/workshop/${j.id}`} style={{ color: tws.timberInk, fontWeight: 600, fontSize: 15 }}>Where, who to report to, pay →</Link>
          </li>
        );
      })}</ul>
    </section>
  );
}
