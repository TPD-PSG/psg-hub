"use client";

// Events stage 3.4 (mock-up "Crew hours"): crew, today, this week, check, from sign-in on phones. Mark a tea or meal
// break taken; worst first. On the day itself it refreshes every minute.
import { useCallback, useEffect, useState } from "react";
import { Chip, Panel } from "@/components/nl";
import { londonToday } from "@/lib/today";

type Row = { pickId: number; name: string; role: string; clockId: number | null; inTime: string | null; outTime: string | null; onShift: boolean; todayLabel: string; weekLabel: string; breaks: { id: number; kind: "tea" | "meal"; time: string }[]; check: { label: string; tone: "good" | "warn" | "bad" | "plain" } };
type Data = { rows: Row[]; onShift: number; alerts: number };
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const small = { fontSize: 12, padding: "2px 8px", border: "1px solid var(--nl-border)", background: "transparent", color: "inherit", cursor: "pointer" } as const;

export default function CrewHours({ eventId, day }: { eventId: number; day: string }) {
  const base = `/api/event-records/${eventId}/hours`;
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const isToday = day === londonToday();
  const load = useCallback(() => {
    fetch(`${base}?day=${day}`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load crew hours"); }).catch(() => null);
  }, [base, day]);
  useEffect(() => {
    load();
    if (!isToday) return;
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load, isToday]);
  async function call(url: string, method: string, body?: unknown) {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setD(j); else setMsg(j.error ?? "That didn't save");
  }

  return (
    <Panel title="Crew hours">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        {d && d.onShift > 0 && <Chip>{`${d.onShift} signed in`}</Chip>}
        {d && d.alerts > 0 && <Chip tone="warn">{`${d.alerts} to check`}</Chip>}
        <span className="text-xs" style={muted}>From sign-in on phones. Alerts: over 12 h a day (14 h max), 1 h meal break every 5 h, 20 min tea break once a session hits 3 h.</span>
      </div>
      {msg && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
      {!d ? <p className="text-sm m-0" style={muted}>Loading…</p> : d.rows.length === 0 ? <p className="text-sm m-0" style={muted}>No crew booked on this day through a crew booking for the event.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 600 }}>
            <thead><tr className="nl-caps text-left">{["Crew", "Today", "This week", "Check", "Breaks"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{d.rows.map(r => (
              <tr key={r.pickId} style={line}>
                <td className="py-2 pr-2"><div className="font-semibold">{r.name}</div><div className="text-xs" style={muted}>{[r.role, r.inTime ? `in ${r.inTime}${r.outTime ? `, out ${r.outTime}` : ""}` : null].filter(Boolean).join(" · ")}</div></td>
                <td className="py-2 pr-2 font-semibold">{r.todayLabel}</td>
                <td className="py-2 pr-2">{r.weekLabel}</td>
                <td className="py-2 pr-2">{r.check.tone === "plain" ? <span className="text-xs" style={muted}>{r.check.label}</span> : <Chip tone={r.check.tone}>{r.check.label}</Chip>}</td>
                <td className="py-2 pr-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {r.breaks.map(b => <button key={b.id} type="button" title="Take this break off" onClick={() => { if (window.confirm("Take this break off?")) void call(`${base}?break=${b.id}`, "DELETE"); }} style={{ ...small, borderStyle: "dashed" }}>{`${b.kind === "meal" ? "Meal" : "Tea"} ${b.time}`}</button>)}
                    {r.onShift && r.clockId && <><button type="button" style={small} onClick={() => void call(base, "POST", { clockId: r.clockId, kind: "tea" })}>+ Tea</button><button type="button" style={small} onClick={() => void call(base, "POST", { clockId: r.clockId, kind: "meal" })}>+ Meal</button></>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
