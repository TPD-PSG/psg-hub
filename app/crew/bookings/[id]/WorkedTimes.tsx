"use client";

// Replacing TeamTrack, stage 4b part 1 (7 Dec 2026): 4 · Worked times on a crew booking. Each booked
// person's worked days: what they sent (agreed, or queried with their times and why) or nothing yet.
// The PM confirms each day, changing the times if need be, or every agreed day at once. A place with
// every worked day confirmed moves to Times confirmed, ready for pay.
import { useCallback, useEffect, useState } from "react";

type W = { call: string; end: string; split: { call: string; end: string } | null };
type Clock = { inTime: string; outTime: string | null; noLocation: boolean; sentLater?: boolean; inMap: string | null; outMap: string | null; briefing?: { name: string; at: string | null; text: string } | null };
type Day = { date: string; label: string; booked: W | null; worked: W | null; hours: number | null; state: string; note: string | null; changed: boolean; clock?: Clock | null };
type Person = { pickId: number; name: string; role: string; status: string; days: Day[]; allConfirmed: boolean; toCheck: number; waiting: number };
type Data = { people: Person[]; waiting: number; toCheck: number };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "w-24 rounded px-2 py-1 text-sm text-white border";
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const t = (w: W) => `${w.call}–${w.end}${w.split ? `, ${w.split.call}–${w.split.end}` : ""}`;
const STATE: Record<string, [string, string]> = {
  to_check: ["Not sent yet", "bg-white/10 text-gray-300"], agreed: ["Agreed", "bg-blue-900/50 text-blue-300"],
  queried: ["Queried", "bg-yellow-900/50 text-yellow-300"], confirmed: ["Confirmed", "bg-emerald-900/60 text-emerald-200"],
};

export default function WorkedTimes({ planId }: { planId: number }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ key: string; call: string; end: string; splitCall: string; splitEnd: string } | null>(null);
  const load = useCallback(() => {
    fetch(`/api/crew/plans/${planId}/times`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load the worked times"); }).catch(() => setErr("Couldn't reach the Hub"));
  }, [planId]);
  useEffect(load, [load]);

  async function post(body: unknown) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew/plans/${planId}/times`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save");
      else { setD(j); setEdit(null); }
    } catch { setErr("Couldn't reach the Hub"); }
    finally { setBusy(false); }
  }

  if (!d) return err ? <p role="alert" className="text-sm text-red-300">{err}</p> : null;
  const worked = d.people.filter(p => p.days.length);
  const agreed = worked.reduce((a, p) => a + p.days.filter(x => x.state === "agreed").length, 0);
  return (
    <section id="times" aria-label="Worked times" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-white font-semibold m-0">4 · Worked times</h2>
        <p className="text-xs m-0" style={muted}>{worked.length === 0 ? "Nobody has worked a day on this yet" : `${d.waiting} waiting for you · ${d.toCheck} not sent by them yet`}</p>
      </div>
      {err && <p role="alert" className="text-sm text-red-300 m-0">{err}</p>}
      {agreed > 0 && <button disabled={busy} onClick={() => post({ all: true })} className="rounded bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white">Confirm the {agreed} agreed day{agreed === 1 ? "" : "s"}</button>}
      {worked.map(p => (
        <div key={p.pickId} className="rounded border p-3 space-y-1.5" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="text-sm"><strong className="text-white">{p.name}</strong> <span className="text-xs" style={muted}>{p.role}{p.allConfirmed ? " · all confirmed" : ""}</span></div>
          <ul className="space-y-1.5">
            {p.days.map(x => {
              const k = `${p.pickId}:${x.date}`;
              const [label, chip] = STATE[x.state] ?? [x.state, "bg-white/10 text-gray-300"];
              return (
                <li key={x.date} className="text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="w-28 shrink-0 text-white">{day(x.date)}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${chip}`}>{label}</span>
                  <span>{x.worked ? t(x.worked) : x.booked ? <span style={muted}>booked {t(x.booked)}</span> : <span style={muted}>no times</span>}{x.hours != null && <span className="text-xs" style={muted}> · {Math.round(x.hours * 100) / 100} hrs</span>}</span>
                  {x.changed && x.booked && <span className="text-xs text-yellow-300">booked {t(x.booked)}</span>}
                  {x.note && <span className="text-xs text-yellow-200">“{x.note}”</span>}
                  {x.clock && (
                    <span className="text-xs" style={muted}>
                      clocked {x.clock.inMap ? <a href={x.clock.inMap} target="_blank" rel="noreferrer" className="underline text-sky-300">{x.clock.inTime}</a> : x.clock.inTime}
                      {x.clock.outTime ? <>–{x.clock.outMap ? <a href={x.clock.outMap} target="_blank" rel="noreferrer" className="underline text-sky-300">{x.clock.outTime}</a> : x.clock.outTime}</> : " (still on)"}
                      {x.clock.noLocation && <span className="text-yellow-300"> · location not shared</span>}
                      {x.clock.sentLater && <span className="text-yellow-300"> · no signal: sent later from the phone</span>}
                    </span>
                  )}
                  {x.clock?.briefing && (
                    <details className="text-xs" style={muted}>
                      <summary className="cursor-pointer">briefing signed by {x.clock.briefing.name}</summary>
                      <p className="whitespace-pre-wrap m-0 mt-1 text-white max-w-prose">{x.clock.briefing.text}</p>
                    </details>
                  )}
                  {edit?.key === k ? (
                    <span className="flex flex-wrap items-center gap-1">
                      <input aria-label="Start" type="time" value={edit.call} onChange={e => setEdit({ ...edit, call: e.target.value })} className={inp} style={field} />
                      <input aria-label="Finish" type="time" value={edit.end} onChange={e => setEdit({ ...edit, end: e.target.value })} className={inp} style={field} />
                      <input aria-label="Second part start" type="time" value={edit.splitCall} onChange={e => setEdit({ ...edit, splitCall: e.target.value })} className={inp} style={field} />
                      <input aria-label="Second part finish" type="time" value={edit.splitEnd} onChange={e => setEdit({ ...edit, splitEnd: e.target.value })} className={inp} style={field} />
                      <button disabled={busy} onClick={() => post({ pickId: p.pickId, date: x.date, call: edit.call, end: edit.end, splitCall: edit.splitCall || null, splitEnd: edit.splitEnd || null })} className="rounded bg-emerald-700 px-2 py-1 text-xs font-semibold text-white">Confirm these</button>
                      <button onClick={() => setEdit(null)} className="text-xs underline" style={muted}>Cancel</button>
                    </span>
                  ) : x.state !== "confirmed" ? (
                    <span className="flex gap-2">
                      {(x.worked || x.booked) && <button disabled={busy} onClick={() => post({ pickId: p.pickId, date: x.date })} className="rounded bg-emerald-800 hover:bg-emerald-700 px-2 py-1 text-xs font-semibold text-white">Confirm</button>}
                      <button onClick={() => { const w = x.worked ?? x.booked; setEdit({ key: k, call: w?.call ?? "", end: w?.end ?? "", splitCall: w?.split?.call ?? "", splitEnd: w?.split?.end ?? "" }); }} className="text-xs underline text-sky-300">Change</button>
                    </span>
                  ) : (
                    <button onClick={() => { const w = x.worked!; setEdit({ key: k, call: w.call, end: w.end, splitCall: w.split?.call ?? "", splitEnd: w.split?.end ?? "" }); }} className="text-xs underline" style={muted}>Change</button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className="text-xs m-0" style={muted}>People clock in and out in the crew app (from 30 minutes before their call; paid from the call), which fills in their times; or they check their times after each day. Tap a clock time to see where they were. When there&apos;s a briefing, they sign it before clocking in; open “briefing signed” for the words they signed. Confirming here counts as your approval for pay. When every day someone worked is confirmed, they move to Times confirmed.</p>
    </section>
  );
}
