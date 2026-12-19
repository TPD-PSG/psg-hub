"use client";
/* eslint-disable @next/next/no-img-element -- photos come from the Hub behind a login, or are picked on this device */

// Events stage 3.3 (mock-up "On the day": Live issues, "Reported from phones with photos"): the day's log of
// issues. Crew report from their phones; the events lead, PMs and directors add them here, say what's being done
// and mark them Done. On the day itself it checks for new reports every 30 seconds.
import { useCallback, useEffect, useState } from "react";
import { Camera, Plus, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { ISSUE_STATUS, issueCounts } from "@/lib/eventOnDayCore";
import { londonToday } from "@/lib/today";
import { inputStyle } from "../eventUi";

type Issue = { id: number; day: string; time: string; text: string; place: string | null; status: keyof typeof ISSUE_STATUS; action: string | null; fromPhone: boolean; reportedByName: string; photos: { id: number; name: string; url: string }[] };
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const f = { ...inputStyle, width: "100%", boxSizing: "border-box" } as const;
const TONE = { open: "bad", action: "warn", done: "good" } as const;
const toDataUrl = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });

export default function LiveIssues({ eventId, day, canEdit }: { eventId: number; day: string; canEdit: boolean }) {
  const base = `/api/event-records/${eventId}/issues`;
  const [list, setList] = useState<Issue[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ text: string; place: string; photos: { name: string; dataUrl: string }[] }>({ text: "", place: "", photos: [] });
  const [busy, setBusy] = useState(false);
  const isToday = day === londonToday();

  const load = useCallback(() => {
    fetch(`${base}?day=${day}`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setList(j.issues); else setMsg(j.error ?? "Couldn't load the issues"); }).catch(() => null);
  }, [base, day]);
  useEffect(() => {
    load();
    if (!isToday) return;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load, isToday]);

  async function call(url: string, method: string, body?: unknown) {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return false; }
    setList((j.issues as Issue[]).filter(i => i.day === day)); return true;
  }
  async function add() {
    setBusy(true);
    if (await call(base, "POST", { ...form, day })) { setForm({ text: "", place: "", photos: [] }); setAdding(false); }
    setBusy(false);
  }
  const c = issueCounts(list ?? []);

  return (
    <Panel title="Live issues">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        {c.open > 0 && <Chip tone="bad">{`${c.open} open`}</Chip>}
        {c.action > 0 && <Chip tone="warn">{`${c.action} being dealt with`}</Chip>}
        {c.done > 0 && <Chip tone="good">{`${c.done} done`}</Chip>}
        <span className="text-xs" style={muted}>Reported from phones with photos{isToday ? ", checked every 30 seconds" : ""}.</span>
        {canEdit && !adding && <span className="ml-auto"><Button kind="outline" icon={Plus} onClick={() => setAdding(true)}>Log an issue</Button></span>}
      </div>
      {msg && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
      {adding && (
        <div className="flex flex-col gap-2 mb-3 p-3" style={{ border: "1px solid var(--nl-border)" }}>
          <label className="flex flex-col text-xs gap-1">What&apos;s the issue<input autoFocus style={f} value={form.text} onChange={e => setForm({ ...form, text: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Where (optional)<input style={f} value={form.place} onChange={e => setForm({ ...form, place: e.target.value })} /></label>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {form.photos.map((p, i) => <button key={i} type="button" onClick={() => setForm({ ...form, photos: form.photos.filter((_, j) => j !== i) })} title="Take this photo off" style={{ padding: 0, border: 0, background: "none", cursor: "pointer" }}><img src={p.dataUrl} alt={p.name} style={{ width: 56, height: 56, objectFit: "cover" }} /></button>)}
            {form.photos.length < 4 && <label className="flex items-center gap-1" style={{ cursor: "pointer" }}><Camera size={14} />Add a photo<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) setForm({ ...form, photos: [...form.photos, { name: file.name, dataUrl: await toDataUrl(file) }] }); }} /></label>}
          </div>
          <div className="flex gap-2 justify-end"><Button kind="outline" onClick={() => setAdding(false)}>Cancel</Button><Button disabled={busy || !form.text.trim()} onClick={() => void add()}>{busy ? "Saving…" : "Log it"}</Button></div>
        </div>
      )}
      {list === null ? <p className="text-sm m-0" style={muted}>Loading…</p> : list.length === 0 ? <p className="text-sm m-0" style={muted}>No issues logged this day.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 560 }}>
            <thead><tr className="nl-caps text-left">{["Time", "Issue", "Status", ""].map((h, i) => <th key={i} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{list.map(i => (
              <tr key={i.id} style={{ ...line, opacity: i.status === "done" ? 0.75 : 1 }}>
                <td className="py-2 pr-2 font-semibold align-top" style={{ width: 56 }}>{i.time}</td>
                <td className="py-2 pr-2 align-top">
                  <div>{i.text}</div>
                  <div className="text-xs" style={muted}>{[i.place, `${i.fromPhone ? "From the phone of" : "Logged by"} ${i.reportedByName}`].filter(Boolean).join(" · ")}</div>
                  {i.photos.length > 0 && <div className="flex gap-1 mt-1">{i.photos.map(p => <a key={p.id} href={p.url} target="_blank" rel="noreferrer" title={p.name}><img src={p.url} alt={`Photo: ${p.name}`} style={{ width: 56, height: 56, objectFit: "cover", border: "1px solid var(--nl-border)" }} /></a>)}</div>}
                </td>
                <td className="py-2 pr-2 align-top" style={{ width: 220 }}>
                  {canEdit ? (
                    <div className="flex flex-col gap-1">
                      <select aria-label="Status" style={f} value={i.status} onChange={e => void call(`${base}/${i.id}`, "PUT", { status: e.target.value })}>{Object.entries(ISSUE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      <input aria-label="What's being done" placeholder="What's being done" style={{ ...f, fontSize: 12 }} defaultValue={i.action ?? ""} onBlur={e => { if (e.target.value.trim() !== (i.action ?? "")) void call(`${base}/${i.id}`, "PUT", { action: e.target.value, ...(i.status === "open" && e.target.value.trim() ? { status: "action" } : {}) }); }} />
                    </div>
                  ) : <><Chip tone={TONE[i.status]}>{ISSUE_STATUS[i.status]}</Chip>{i.action && <div className="text-xs mt-1">{i.action}</div>}</>}
                </td>
                <td className="py-2 align-top" style={{ width: 28 }}>{canEdit && <button type="button" aria-label={`Remove the ${i.time} issue`} onClick={() => { if (window.confirm("Remove this issue from the log?")) void call(`${base}/${i.id}`, "DELETE"); }} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
