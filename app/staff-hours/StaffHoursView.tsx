"use client";

// Replacing TeamTrack, stage 1d (7 Dec 2026): each PSG staff member's hours, from clock-on and clock-off
// times (half days logged without clock times count 4 hours each, marked "est."), their 17-week average
// against the 48-hour limit, and their signed opt-out. Admins see everyone and record opt-outs.
import { Fragment, useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import { OPT_OUT_NOTICE_MONTHS } from "@/lib/workingTimeCore";
import { londonToday } from "@/lib/today";

type Person = {
  id: number; name: string; thisWeek: number; lastWeek: number; average: number; estimated: boolean; flag: "over" | "near" | null;
  weeks: { monday: string; hours: number; estimated: boolean }[];
  optOut: { id: number; state: "opted-out" | "notice" | "ended"; signedAt: string; noticeAt: string | null; endsAt: string | null; note: string | null; recordedBy: string | null } | null;
};
export type HoursData = { people: Person[]; admin: boolean; limit: number; weeks: number };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1 text-sm text-white border";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const today = () => londonToday();

function OptOutCell({ p, admin, reload }: { p: Person; admin: boolean; reload: () => void }) {
  const [form, setForm] = useState<"sign" | "notice" | null>(null);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const o = p.optOut && p.optOut.state !== "ended" ? p.optOut : null;

  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? "That didn't save."); return; }
    setForm(null);
    reload();
  }

  return (
    <div className="space-y-1 text-xs">
      {!o ? <span style={muted}>No opt-out{p.optOut?.state === "ended" ? ` (last one ended ${fmtDate(p.optOut.endsAt)})` : ""}</span>
        : o.state === "notice" ? <span className="text-yellow-300">Opted out until {fmtDate(o.endsAt)} (notice given {fmtDate(o.noticeAt)})</span>
          : <span className="text-white">Opted out, signed {fmtDate(o.signedAt)}{o.note ? <span style={muted}> · {o.note}</span> : null}</span>}
      {admin && !form && (
        <div className="flex gap-3">
          {!o && <button onClick={() => { setForm("sign"); setDate(today()); }} className="text-blue-400 hover:text-blue-300">Record a signed opt-out</button>}
          {o?.state === "opted-out" && <button onClick={() => { setForm("notice"); setDate(today()); }} className="text-blue-400 hover:text-blue-300">They&apos;ve given notice</button>}
          {o && <button onClick={async () => { if (await confirmDialog(`Remove ${p.name}'s opt-out? Only do this if it was recorded by mistake.`, { danger: true, confirmLabel: "Remove" })) void send(`/api/staff-hours/opt-outs/${o.id}`, "DELETE"); }} style={muted}>Remove</button>}
        </div>
      )}
      {form && (
        <div className="flex gap-2 flex-wrap items-center">
          <label className="flex items-center gap-1" style={muted}>{form === "sign" ? "Signed" : "Notice given"}<input type="date" max={today()} className={inp} style={inpStyle} value={date} onChange={e => setDate(e.target.value)} /></label>
          {form === "sign" && <input className={inp} style={inpStyle} value={note} onChange={e => setNote(e.target.value)} placeholder="Where the signed copy is" maxLength={300} />}
          <button onClick={() => (form === "sign" ? send("/api/staff-hours/opt-outs", "POST", { userId: p.id, signedAt: date, note }) : send(`/api/staff-hours/opt-outs/${o!.id}`, "PATCH", { noticeAt: date }))} className="text-white px-2 py-1 rounded" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
          <button onClick={() => setForm(null)} style={muted}>Cancel</button>
          {form === "notice" && <span style={muted}>It ends {OPT_OUT_NOTICE_MONTHS} months after the notice.</span>}
        </div>
      )}
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </div>
  );
}

export default function StaffHoursView({ initial }: { initial: HoursData | null }) {
  const [d, setD] = useState<HoursData | null>(initial);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const reload = () => fetch("/api/staff-hours").then(r => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setError(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial) void reload(); }, []);

  if (error) return <p style={muted}>Working hours are for PSG staff.</p>;
  if (!d) return <p style={muted}>Loading…</p>;
  const over = d.people.filter(p => p.flag === "over").length;

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Working hours</h1>
        <p className="text-sm mt-1 max-w-3xl" style={muted}>
          Hours from clock-on and clock-off times. Days logged in half days without clock times count 4 hours a half day (marked est.).
          The law limits work to an average of {d.limit} hours a week over {d.weeks} weeks unless someone has signed an opt-out.
          {d.admin ? "" : " You see your own hours."}
        </p>
      </div>
      {over > 0 && <p className="text-sm px-3 py-2 rounded-lg border border-red-500/40 bg-red-900/20 text-red-300 w-fit">⚠ {over} {over === 1 ? "person is" : "people are"} over {d.limit} hours on average without an opt-out</p>}
      <div className="rounded-lg border overflow-x-auto" style={card}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left" style={muted}>
              <th className="px-4 py-3 font-medium">Name</th><th className="px-4 py-3 font-medium">This week</th><th className="px-4 py-3 font-medium">Last week</th>
              <th className="px-4 py-3 font-medium">{d.weeks}-week average</th><th className="px-4 py-3 font-medium">Opt-out</th>
            </tr>
          </thead>
          <tbody>
            {d.people.map(p => (
              <Fragment key={p.id}>
                <tr className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-4 py-3"><button onClick={() => setOpen(o => (o === p.id ? null : p.id))} className="text-white hover:underline text-left">{p.name}</button></td>
                  <td className="px-4 py-3 text-white">{p.thisWeek}h</td>
                  <td className="px-4 py-3" style={muted}>{p.lastWeek}h</td>
                  <td className="px-4 py-3">
                    <span className={p.flag === "over" ? "text-red-300 font-semibold" : p.flag === "near" ? "text-yellow-300" : "text-white"}>{p.average}h</span>
                    {p.estimated && <span className="ml-1 text-xs" style={muted}>est.</span>}
                    {p.flag === "over" && <div className="text-xs text-red-300">Over {d.limit}h without an opt-out</div>}
                    {p.flag === "near" && <div className="text-xs text-yellow-300">Close to {d.limit}h</div>}
                  </td>
                  <td className="px-4 py-3"><OptOutCell p={p} admin={d.admin} reload={reload} /></td>
                </tr>
                {open === p.id && (
                  <tr style={{ borderColor: "var(--psg-card-border)" }}>
                    <td colSpan={5} className="px-4 pb-3">
                      <div className="flex gap-1 flex-wrap text-xs">
                        {p.weeks.map(w => (
                          <span key={w.monday} title={`Week of ${fmtDate(w.monday)}`} className={`px-2 py-1 rounded ${w.hours > d.limit ? "bg-red-900/50 text-red-300" : "bg-white/5"}`} style={w.hours > d.limit ? undefined : muted}>
                            {fmtDate(w.monday).replace(/ \d{4}$/, "")}: {w.hours}h{w.estimated ? "*" : ""}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs" style={muted}>Click a name for week by week. * includes half days without clock times.</p>
    </div>
  );
}
