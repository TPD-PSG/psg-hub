"use client";

// Replacing TeamTrack, TWS stage part b (7 Dec 2026): who's in the workshop, week by week. Booked and
// pencilled builds, "Busy (PSG)" for people who also work for PSG (no PSG details), "Not available",
// bank holidays in the week headings (never work days, left out of the day counts), and the standard
// workshop day, which workshop managers can change.
import { useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import type { WorkshopDay } from "@/lib/workshopDayCore";
import type { WeekCell } from "@/lib/workshopCrew";
import { departmentLabel } from "@/lib/staffing";
import { btnLine, btnSolid, card, h2, input, label as lbl, muted, pageHeader } from "@/lib/twsUi";
import { londonToday } from "@/lib/today";

type Week = { monday: string; friday: string; sunday: string; bankHolidays: string[]; workDays: number };
export type GridData = { space: SpaceTheme; day: WorkshopDay; canEditDay: boolean; weeks: Week[]; rows: { id: number; name: string; department: string | null; linked: boolean; cells: WeekCell[][] }[] };

const short = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const STYLE: Record<WeekCell["kind"], React.CSSProperties> = {
  booked: { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" },
  pencil: { background: "transparent", color: "var(--tws-ink)", border: "1px dashed var(--tws-char)" },
  psg: { background: "var(--tws-line)", color: "var(--tws-ink)" },
  off: { background: "transparent", color: "#b91c1c", border: "1px solid #b91c1c" },
  free: { background: "transparent", color: "var(--tws-muted)", border: "1px solid var(--tws-line)" },
};
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hours = (d: WorkshopDay) => Math.round(((mins(d.end) - mins(d.start) - d.lunchMinutes) / 60) * 100) / 100;

export default function WorkshopCrewView({ initial }: { initial: GridData }) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [editDay, setEditDay] = useState<WorkshopDay | null>(null);
  const { space, day, weeks, rows } = data;
  const base = `/spaces/${space.slug}`;

  async function go(from: string) {
    setBusy(true);
    try {
      const r = await fetch(`/api/spaces/${space.slug}/workshop-crew?weeks=${weeks.length}&from=${from}`);
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't load");
      setData(x);
    } finally { setBusy(false); }
  }
  async function saveDay() {
    if (!editDay) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/spaces/${space.slug}/workshop-day`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editDay) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't save");
      setData({ ...data, day: x.day }); setEditDay(null);
    } finally { setBusy(false); }
  }

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › Who&apos;s in</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Who&apos;s in the workshop</h1>
        <span className="text-sm" style={muted}>Staff and freelancers by week. Bank holidays are closed days: never offered, and left out of day counts. People who also work for PSG show as Busy (PSG) when they&apos;re on PSG work.</span>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-4">
        <section style={card} className="flex flex-col gap-3" aria-label="The workshop day">
          <div className="flex justify-between gap-3 flex-wrap items-baseline">
            <h2 style={h2}>The workshop day</h2>
            {data.canEditDay && !editDay && <button type="button" style={btnLine} onClick={() => setEditDay(day)}>Change</button>}
          </div>
          {!editDay ? (
            <p className="text-sm m-0">{day.start} to {day.end}, with {day.lunchMinutes} minutes for lunch: {hours(day)} hours a day, Monday to Friday.{day.location ? ` At ${day.location}.` : ""}</p>
          ) : (
            <div className="flex gap-3 flex-wrap items-end">
              <div><label style={lbl} htmlFor="wd-start">Start</label><input id="wd-start" type="time" style={input} value={editDay.start} onChange={e => setEditDay({ ...editDay, start: e.target.value })} /></div>
              <div><label style={lbl} htmlFor="wd-end">Finish</label><input id="wd-end" type="time" style={input} value={editDay.end} onChange={e => setEditDay({ ...editDay, end: e.target.value })} /></div>
              <div><label style={lbl} htmlFor="wd-lunch">Lunch (minutes)</label><input id="wd-lunch" type="number" min={0} max={120} style={{ ...input, width: 110 }} value={editDay.lunchMinutes} onChange={e => setEditDay({ ...editDay, lunchMinutes: Number(e.target.value) })} /></div>
              <div className="flex-1 min-w-[200px]"><label style={lbl} htmlFor="wd-loc">Where the workshop is</label><input id="wd-loc" style={input} value={editDay.location} onChange={e => setEditDay({ ...editDay, location: e.target.value })} /></div>
              <button type="button" disabled={busy} style={btnSolid} onClick={saveDay}>Save</button>
              <button type="button" disabled={busy} style={btnLine} onClick={() => setEditDay(null)}>Cancel</button>
            </div>
          )}
        </section>

        <div className="flex gap-2 flex-wrap items-center">
          <button type="button" disabled={busy} style={btnLine} onClick={() => go(shift(weeks[0].monday, -7 * weeks.length))}>Earlier</button>
          <button type="button" disabled={busy} style={btnLine} onClick={() => go(londonToday())}>This week</button>
          <button type="button" disabled={busy} style={btnLine} onClick={() => go(shift(weeks[0].monday, 7 * weeks.length))}>Later</button>
          <span className="text-sm flex gap-3 flex-wrap" style={muted}>
            {(["booked", "pencil", "psg", "off", "free"] as const).map(k => <span key={k} className="flex items-center gap-1"><span aria-hidden style={{ ...STYLE[k], display: "inline-block", width: 12, height: 12 }} />{{ booked: "Booked", pencil: "Pencilled", psg: "Busy (PSG)", off: "Not available", free: "Said they're free" }[k]}</span>)}
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="text-sm" style={{ borderCollapse: "collapse", minWidth: 720, width: "100%" }}>
            <thead>
              <tr>
                <th scope="col" className="text-left p-2" style={{ position: "sticky", left: 0, background: "var(--tws-card)", minWidth: 160 }}>Person</th>
                {weeks.map(w => (
                  <th key={w.monday} scope="col" className="text-left p-2 align-bottom" style={{ minWidth: 120, background: w.bankHolidays.length ? "var(--tws-line)" : undefined }}>
                    <div>w/c {short(w.monday)}</div>
                    <div className="font-normal text-xs" style={muted}>{w.workDays} work day{w.workDays === 1 ? "" : "s"}</div>
                    {w.bankHolidays.map(b => <div key={b} className="font-normal text-xs" style={{ color: "#b45309" }}>BH {dow(b)} {short(b)}</div>)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={weeks.length + 1} className="p-3" style={muted}>No staff yet. Add people on the <Link href={`${base}/staff`} style={{ color: "var(--tws-accent-ink)" }}>Staff</Link> page.</td></tr>}
              {rows.map(r => (
                <tr key={r.id} style={{ borderTop: "1px solid var(--tws-line)" }}>
                  <th scope="row" className="text-left p-2 font-semibold" style={{ position: "sticky", left: 0, background: "var(--tws-card)" }}>
                    {r.name}<div className="font-normal text-xs" style={muted}>{[departmentLabel(r.department), r.linked ? "Also PSG crew directory" : ""].filter(Boolean).join(" · ")}</div>
                  </th>
                  {r.cells.map((cs, i) => (
                    <td key={weeks[i].monday} className="p-1 align-top">
                      <div className="flex flex-col gap-1">{cs.map((c, j) => (
                        <span key={j} className="px-2 py-1 text-xs" style={STYLE[c.kind]} title={c.label}>
                          {c.kind === "booked" || c.kind === "pencil" ? <>{c.label}{c.days !== undefined ? ` · ${c.days}d` : ""}{c.kind === "pencil" ? " (pencil)" : ""}</> : c.label}
                        </span>))}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
