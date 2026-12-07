"use client";

// Crew pay days (replacing TeamTrack, stage 0, 7 Dec 2026), on the crew directory. Crew are paid on the 1st and
// 3rd Friday of each month; a bank-holiday Friday moves to the working day before. Each pay day takes the shifts
// worked up to the cut-off (the Sunday before, unless an admin changes it), once their times are confirmed.
import { useEffect, useState } from "react";

type PayDay = { friday: string; payDay: string; moved: boolean; shiftsFrom: string; shiftsTo: string };
type Data = { rules: { cutoffDay: number; bankHoliday: "before" | "after" }; upcoming: PayDay[]; lastYear: number; canEdit: boolean };
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const day = (iso: string, withDay = true) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { ...(withDay ? { weekday: "short" } : {}), day: "numeric", month: "short", timeZone: "UTC" });

export default function CrewPayDays() {
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Data["rules"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/crew/pay-days").then(r => (r.ok ? r.json() : null)).then(d => { if (d) setData(d); }).catch(() => {});
  }, []);
  if (!data) return null;

  async function save() {
    setError(null);
    const r = await fetch("/api/crew/pay-days", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok) { setError(j?.error ?? "Couldn't save. Try again."); return; }
    setData(j); setEditing(false);
  }

  const { rules, upcoming } = data;
  return (
    <section aria-label="Crew pay days" className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-semibold text-white text-sm">Crew pay days</h2>
          <p className="text-xs mt-0.5" style={muted}>
            1st and 3rd Friday of the month. Each takes the shifts worked up to the {WEEKDAYS[rules.cutoffDay]} before, once their times are confirmed. A bank holiday moves pay to the working day {rules.bankHoliday}.
          </p>
        </div>
        {data.canEdit && !editing && <button onClick={() => { setDraft(rules); setEditing(true); }} className="text-xs text-blue-400 hover:text-blue-300">Change rules</button>}
      </div>
      {editing && draft && (
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1 text-xs" style={muted}>Shifts stop at the
            <select className="rounded px-2 py-1.5 text-sm text-white border" style={field} value={draft.cutoffDay} onChange={e => setDraft({ ...draft, cutoffDay: Number(e.target.value) })}>
              {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w} before pay day</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs" style={muted}>Pay day on a bank holiday
            <select className="rounded px-2 py-1.5 text-sm text-white border" style={field} value={draft.bankHoliday} onChange={e => setDraft({ ...draft, bankHoliday: e.target.value === "after" ? "after" : "before" })}>
              <option value="before">Working day before</option>
              <option value="after">Working day after</option>
            </select>
          </label>
          <button onClick={save} className="text-xs px-3 py-1.5 rounded font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
          <button onClick={() => { setEditing(false); setError(null); }} className="text-xs px-3 py-1.5 rounded" style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>Cancel</button>
          {error && <span className="text-xs" style={{ color: "#f87171" }}>{error}</span>}
        </div>
      )}
      {upcoming.length === 0 ? (
        <p className="text-xs" style={muted}>No pay days worked out: the bank holiday list runs to {data.lastYear}.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {upcoming.map(p => (
            <li key={p.friday} className="rounded p-2 text-sm" style={{ backgroundColor: "rgba(255,255,255,0.04)" }}>
              <div className="font-medium text-white">{day(p.payDay)}</div>
              <div className="text-xs" style={muted}>Shifts {day(p.shiftsFrom, false)} to {day(p.shiftsTo, false)}</div>
              {p.moved && <div className="text-xs text-amber-300">Moved from {day(p.friday)} (bank holiday)</div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
