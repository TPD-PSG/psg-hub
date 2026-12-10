"use client";

// Interviews (build plan stage 4, 10 Dec 2026): choose the interviewers, see when they're busy on the
// Hub calendar, then book one time or offer several for the applicant to pick on their booking link.
import { useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import type { RecApplicantFull } from "@/lib/recruitmentRecord";
import { Badge, Btn, Panel, field, fieldStyle, muted } from "../../recUi";

type Busy = { userId: number; name: string; start: string; end: string; what: string; maybe?: boolean };
type P = { a: RecApplicantFull; busy: boolean; meId: number; act: (b: Record<string, unknown>) => Promise<unknown> };

const overlaps = (start: string, mins: number, b: Busy) => { const s = new Date(start).getTime(), e = s + mins * 60_000; return new Date(b.start).getTime() < e && new Date(b.end).getTime() > s; };

export default function InterviewPanel({ a, busy, meId, act }: P) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(a.stage === "phone_screen" ? "Phone screen" : a.stage === "task" ? "Practical task" : a.stage === "culture_fit" ? "Culture-fit meeting" : "Interview");
  const [lengthMins, setLength] = useState(a.stage === "phone_screen" ? 30 : 60);
  const [whereKind, setWhereKind] = useState(a.stage === "phone_screen" ? "phone" : "in_person");
  const [whereText, setWhereText] = useState("");
  const [onlineUrl, setOnlineUrl] = useState("");
  const [people, setPeople] = useState<number[]>(() => [...new Set([meId, ...a.job.team.map(t => t.id)])].filter(id => a.users.some(u => u.id === id)).slice(0, 3));
  const [times, setTimes] = useState<string[]>([""]);
  const [busyList, setBusyList] = useState<Busy[]>([]);
  const [link, setLink] = useState<string | null>(null);

  const filled = times.filter(Boolean);
  // When the interviewers are busy around the times chosen (from their Hub calendars)
  useEffect(() => {
    if (!open || !people.length || !filled.length) return;
    const ts = filled.map(t => new Date(t).getTime()).filter(Number.isFinite);
    if (!ts.length) return;
    const from = new Date(Math.min(...ts) - 86400e3).toISOString(), to = new Date(Math.max(...ts) + 86400e3).toISOString();
    let live = true;
    fetch(`/api/recruitment/busy?ids=${people.join(",")}&from=${from}&to=${to}`).then(r => r.json()).then(d => live && setBusyList(d.busy ?? [])).catch(() => null);
    return () => { live = false; };
  }, [open, people, filled.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (mode: "book" | "offer") => {
    const r = await act({ action: "interview", mode, title, lengthMins, whereKind, whereText, onlineUrl, interviewerIds: people, stage: a.stage, times: filled.map(t => new Date(t).toISOString()) }) as { link?: string } | false;
    if (r) { setOpen(false); setTimes([""]); if (r.link) setLink(r.link); }
  };
  const live = a.interviews.filter(i => i.status !== "cancelled");
  return (
    <Panel title="Interviews" note="Interviewers see booked interviews on their Hub calendar."
      actions={!open && a.status !== "disqualified" ? <Btn onClick={() => setOpen(true)}>Schedule</Btn> : undefined}>
      {link && <p className="text-xs m-0 mb-2 break-all" style={{ color: "#F2C46B" }}>Booking link (emailed to them if email is set up): {link}</p>}
      {open && (
        <div className="space-y-2 rounded-lg border p-3 mb-2" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="grid gap-2 sm:grid-cols-3">
            <input aria-label="What it is" className={field} style={fieldStyle} value={title} maxLength={120} onChange={e => setTitle(e.target.value)} />
            <select aria-label="Length" className={field} style={fieldStyle} value={lengthMins} onChange={e => setLength(Number(e.target.value))}>{a.lengths.map(l => <option key={l} value={l}>{l < 60 ? `${l} minutes` : `${l / 60} hour${l > 60 ? "s" : ""}`}</option>)}</select>
            <select aria-label="Where" className={field} style={fieldStyle} value={whereKind} onChange={e => setWhereKind(e.target.value)}>{Object.entries(a.whereKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          {whereKind === "in_person" && <input aria-label="Address or room" placeholder="Address or room" className={field} style={fieldStyle} value={whereText} maxLength={300} onChange={e => setWhereText(e.target.value)} />}
          {(whereKind === "teams" || whereKind === "zoom") && <input aria-label="Meeting link" placeholder="Meeting link (https://…), or leave blank and send it later" className={field} style={fieldStyle} value={onlineUrl} maxLength={500} onChange={e => setOnlineUrl(e.target.value)} />}
          {whereKind === "phone" && <input aria-label="Who calls whom" placeholder="e.g. We'll call you on the number you gave" className={field} style={fieldStyle} value={whereText} maxLength={300} onChange={e => setWhereText(e.target.value)} />}
          <fieldset className="border rounded p-2" style={{ borderColor: "var(--psg-card-border)" }}>
            <legend className="text-xs px-1" style={muted}>Interviewers</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1 max-h-28 overflow-y-auto">
              {a.users.map(u => <label key={u.id} className="text-xs text-white flex items-center gap-1"><input type="checkbox" checked={people.includes(u.id)} onChange={e => setPeople(p => (e.target.checked ? [...p, u.id] : p.filter(x => x !== u.id)))} />{u.name}</label>)}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <span className="text-xs" style={muted}>Times (UK time). One to book it now; several to let them choose.</span>
            {times.map((t, i) => {
              const clash = t ? busyList.filter(b => people.includes(b.userId) && overlaps(t, lengthMins, b)) : [];
              return (
                <div key={i}>
                  <div className="flex gap-2">
                    <input type="datetime-local" step={900} aria-label={`Time ${i + 1}`} className={field} style={fieldStyle} value={t} onChange={e => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} />
                    {times.length > 1 && <button type="button" aria-label={`Remove time ${i + 1}`} className="px-2 bg-transparent border-0" style={{ color: "#FFB4A8" }} onClick={() => setTimes(times.filter((_, j) => j !== i))}>×</button>}
                  </div>
                  {clash.length > 0 && <p className="text-xs m-0 mt-0.5" style={{ color: "#F2C46B" }}>{clash.map(b => `${b.name}: ${b.what}${b.maybe ? " (maybe)" : ""}`).join(" · ")}</p>}
                  {t && !clash.length && people.length > 0 && <p className="text-xs m-0 mt-0.5" style={{ color: "#7FE0A8" }}>Everyone&apos;s free</p>}
                </div>
              );
            })}
            {times.length < 10 && <Btn onClick={() => setTimes([...times, ""])}>+ Another time</Btn>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn kind="primary" onClick={() => send("offer")} disabled={busy || !filled.length || !people.length}>Send booking link</Btn>
            <Btn onClick={() => send("book")} disabled={busy || filled.length !== 1 || !people.length}>Book this time</Btn>
            <Btn onClick={() => setOpen(false)}>Cancel</Btn>
          </div>
        </div>
      )}
      {!live.length && !open && <p className="text-sm m-0" style={muted}>None yet.</p>}
      <ul className="m-0 p-0 list-none text-sm space-y-2">
        {live.map(i => (
          <li key={i.id} className="border-t pt-2 first:border-t-0 first:pt-0" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-white font-semibold">{i.title} <Badge tone={i.status === "booked" ? "good" : "warn"}>{i.status === "booked" ? "Booked" : "Waiting for them to choose"}</Badge></span>
              <Btn onClick={async () => { if (await confirmDialog(i.status === "booked" ? "Cancel this interview? They're emailed to say so." : "Cancel the booking link?", { confirmLabel: "Cancel interview", danger: true })) act({ action: "cancel_interview", interviewId: i.id }); }} disabled={busy}>Cancel</Btn>
            </div>
            <div className="text-xs" style={muted}>{i.line ?? `Times offered: ${i.slots.join("; ")}`} · {i.where}{i.whereText ? ` (${i.whereText})` : ""} · {i.interviewers.join(", ")}</div>
            {i.status === "offered" && <a href={`/interview/${i.code}`} target="_blank" rel="noreferrer" className="text-xs no-underline" style={{ color: "#C9D2F0" }}>Their booking link (open to copy it)</a>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
